// npm metadata keeps the three-part desktop version. The fourth component
// distinguishes browser packages rebuilt for different desktop builds.
export function manifestVersion(metadata) {
  const build = process.env.BUILD_NUMBER ?? String(metadata.gogemsBuild);
  const version = [metadata.version, build].join('.');
  if (!/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){3}$/.test(version)
      || Number(build) < 1 || version.split('.').some(part => Number(part) > 65535)) {
    throw Error('Invalid Gogems extension version: ' + version);
  }
  return version;
}
