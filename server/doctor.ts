import { getKey } from './settings.ts'

console.log(`DubLock · Node ${process.versions.node} · ${process.platform}/${process.arch}`)
console.log(`Local key: ${getKey() ? 'present (not authenticated)' : 'absent — set PRESAGE_API_KEY in .env.local'}`)
try {
  const { SmartSpectraSDK, MetricType } = await import('@smartspectra/node-sdk')
  console.log(`SmartSpectra native runtime: ${SmartSpectraSDK.version} · FACE_LANDMARKS ${MetricType.FACE_LANDMARKS}`)
  console.log('Camera and mic permissions are handled in the browser, even when Node runs in WSL.')
  console.log('No measurement started. To test with licensed recordings and a real key: npm run test:presage')
} catch {
  process.exitCode = 1
  console.error('Native runtime failed to load. Check the supported platforms and repeat npm ci on this machine.')
}
