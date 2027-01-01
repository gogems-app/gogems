use std::io::{self, BufRead, BufReader, Read, Write};
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::thread;
use std::time::Duration;

/// Firefox Native Messaging 中转程序（PRD 7.2 / 8.2）：
/// - 由 Firefox 按用户级清单启动；
/// - 只在 stdin/stdout（4 字节小端长度前缀帧）与 `~/Library/Application Support/Gogems/gogems-{main,newtab}.sock`（行分隔 JSON）之间纯透传；
/// - 不解析也不保存任何收藏数据；单条下发消息严格限制 ≤ 1MB。

const MAX_NM_MSG_BYTES: usize = 1024 * 1024;

fn socket_paths(home: Option<PathBuf>, custom: Option<PathBuf>, id: Option<&str>) -> Vec<PathBuf> {
    if let Some(path) = custom {
        return vec![path];
    }
    let Some(home) = home.filter(|p| p.is_absolute()) else {
        return vec![];
    };
    let dir = home.join("Library/Application Support/Gogems");
    let mut paths = Vec::new();
    match id {
        Some("gogems-main@gogems.app") => paths.push(dir.join("gogems-main.sock")),
        Some("gogems-newtab@gogems.app") => paths.push(dir.join("gogems-newtab.sock")),
        None => paths.push(dir.join("gogems.sock")),
        Some(_) => return vec![],
    }
    paths
}

fn finish(stream: &UnixStream) -> ! {
    let _ = stream.shutdown(std::net::Shutdown::Both);
    std::process::exit(0)
}

fn read_nm_frame<R: Read>(reader: &mut R) -> io::Result<Option<Vec<u8>>> {
    let mut len_buf = [0u8; 4];
    match reader.read_exact(&mut len_buf) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(e) => return Err(e),
    }
    let len = u32::from_le_bytes(len_buf) as usize;
    if len == 0 || len > 16 * 1024 * 1024 {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "invalid native messaging length",
        ));
    }
    let mut payload = vec![0u8; len];
    reader.read_exact(&mut payload)?;
    Ok(Some(payload))
}

fn write_nm_frame<W: Write>(writer: &mut W, payload: &[u8]) -> io::Result<()> {
    if payload.len() > MAX_NM_MSG_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "message exceeds 1MB Native Messaging limit",
        ));
    }
    let len_bytes = (payload.len() as u32).to_le_bytes();
    writer.write_all(&len_bytes)?;
    writer.write_all(payload)?;
    writer.flush()
}

fn connect_with_retry(paths: &[PathBuf]) -> io::Result<UnixStream> {
    let mut last_err = io::Error::new(io::ErrorKind::NotConnected, "socket not ready");
    for _ in 0..10 {
        for path in paths {
            match UnixStream::connect(path) {
                Ok(s) => return Ok(s),
                Err(e) => last_err = e,
            }
        }
        thread::sleep(Duration::from_millis(200));
    }
    Err(last_err)
}

fn main() {
    let paths = socket_paths(
        std::env::var_os("HOME").map(PathBuf::from),
        std::env::var_os("GOGEMS_SOCKET_PATH").map(PathBuf::from),
        std::env::args().nth(2).as_deref(),
    );
    if paths.is_empty() {
        std::process::exit(1);
    }
    let stream = match connect_with_retry(&paths) {
        Ok(s) => s,
        Err(_) => {
            // 桌面端未运行时干净退出，由扩展自动重试或引导打开 Gogems
            std::process::exit(1);
        }
    };

    let read_stream = match stream.try_clone() {
        Ok(s) => s,
        Err(_) => std::process::exit(1),
    };
    let mut write_stream = stream;

    // 线程 1：Unix 域套接字（桌面端）→ stdout（Firefox 扩展）
    thread::spawn(move || {
        let mut reader = BufReader::new(read_stream);
        let mut stdout = io::stdout();
        let mut line = String::new();
        loop {
            line.clear();
            match (&mut reader)
                .take((MAX_NM_MSG_BYTES + 1) as u64)
                .read_line(&mut line)
            {
                Ok(0) | Err(_) => break,
                Ok(_) => {
                    if !line.ends_with('\n') {
                        break;
                    }
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if write_nm_frame(&mut stdout, trimmed.as_bytes()).is_err() {
                        break;
                    }
                }
            }
        }
        finish(reader.get_ref());
    });

    // 主线程：stdin（Firefox 扩展）→ Unix 域套接字（桌面端）
    let mut stdin = io::stdin().lock();
    while let Ok(Some(frame)) = read_nm_frame(&mut stdin) {
        if write_stream.write_all(&frame).is_err() {
            break;
        }
        if write_stream.write_all(b"\n").is_err() {
            break;
        }
        if write_stream.flush().is_err() {
            break;
        }
    }

    finish(&write_stream);
}

#[test]
fn role_paths_fail_closed_and_allow_custom_override() {
    assert!(socket_paths(None, None, None).is_empty());
    assert!(socket_paths(Some("/home/user".into()), None, Some("unknown")).is_empty());
    for role in ["main", "newtab"] {
        let paths = socket_paths(
            Some("/home/user".into()),
            None,
            Some(&format!("gogems-{role}@gogems.app")),
        );
        assert!(paths[0].ends_with(format!("gogems-{role}.sock")));
        assert_eq!(paths.len(), 1);
    }
    assert_eq!(
        socket_paths(None, Some("custom".into()), None),
        vec![PathBuf::from("custom")]
    );
}
