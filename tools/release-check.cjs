// Runs before a release build: npm run release
// Then try the Update button from the version before it: old copies read the new file with their own code.
// The version stands in two places, and the update button goes wrong when they differ.
const fs = require('fs'), path = require('path');
process.chdir(path.join(__dirname, '..'));
const toml = /^version = "([^"]+)"/m.exec(fs.readFileSync('millennium.toml', 'utf8'))?.[1];
const code = /VERSION = '([^']+)'/.exec(fs.readFileSync('frontend/suite/version.ts', 'utf8'))?.[1];
if (!toml || toml !== code || !/^\d+\.\d+\.\d+$/.test(toml)) {
	console.error(`millennium.toml says ${toml}, frontend/suite/version.ts says ${code}. Both need the same number, like 1.6.0.`);
	process.exit(1);
}
console.log(`OK. Publish the release with the tag v${toml} and the file named exactly vaporkit.star, as "latest" (not a pre-release).`);
