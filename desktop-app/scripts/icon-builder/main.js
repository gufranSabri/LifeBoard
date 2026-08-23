// Renders resources/icon.svg into the raster assets electron-builder needs:
//   resources/icon.icns  (macOS app + Dock icon)
//   resources/icon.png   (1024px master, used by Linux/Windows targets)
//
// Rasterizing is done with Electron's own bundled Chromium rather than an
// image library, so icon generation needs no extra dependencies and renders
// the SVG with exactly the engine the app itself ships.
//
// Run with:  npm run icons  (CommonJS: Electron's main process requires it)
const { app, BrowserWindow, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const projectRoot = path.resolve(__dirname, '..', '..')
// Scratch dir for the intermediate HTML shells, kept inside the project so
// sandboxed temp-dir policies can't block the file:// loads.
const scratchDir = path.join(projectRoot, 'resources', '.icon-build')
const resourcesDir = path.join(projectRoot, 'resources')
const svgPath = path.join(resourcesDir, 'icon.svg')

// The icon sizes an .icns needs, with the @2x variants Retina displays use.
const ICNS_SLICES = [
  { name: 'icon_16x16.png', size: 16 },
  { name: 'icon_16x16@2x.png', size: 32 },
  { name: 'icon_32x32.png', size: 32 },
  { name: 'icon_32x32@2x.png', size: 64 },
  { name: 'icon_128x128.png', size: 128 },
  { name: 'icon_128x128@2x.png', size: 256 },
  { name: 'icon_256x256.png', size: 256 },
  { name: 'icon_256x256@2x.png', size: 512 },
  { name: 'icon_512x512.png', size: 512 },
  { name: 'icon_512x512@2x.png', size: 1024 }
]

// Renders the SVG once at full resolution. Every smaller slice is derived
// from this master with `sips` rather than by re-rendering: one Chromium
// window is all this needs, and sips' Lanczos downscaling gives cleaner
// small icons than rasterizing the vector directly at 16px would.
const MASTER_SIZE = 1024

async function renderMasterPng(svg) {
  const win = new BrowserWindow({
    width: MASTER_SIZE,
    height: MASTER_SIZE,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    useContentSize: true,
    webPreferences: {}
  })

  const html = `<!doctype html><meta charset="utf-8">
<style>
  html,body { margin:0; padding:0; background:transparent; overflow:hidden; }
  svg { display:block; width:${MASTER_SIZE}px; height:${MASTER_SIZE}px; }
</style>
${svg}`

  // Written to a real file rather than a data: URL — Chromium rejects data
  // URLs beyond a length limit this SVG comfortably exceeds.
  fs.mkdirSync(scratchDir, { recursive: true })
  const tmpHtml = path.join(scratchDir, 'icon-master.html')
  fs.writeFileSync(tmpHtml, html, 'utf-8')
  await win.loadFile(tmpHtml)
  // Let gradients/filters settle before capturing.
  await new Promise((r) => setTimeout(r, 400))

  const image = await win.webContents.capturePage()
  win.destroy()
  return image.toPNG()
}

// Downscale the master to `size` using macOS's own image pipeline.
function resizeWithSips(masterPath, size, outPath) {
  fs.copyFileSync(masterPath, outPath)
  execFileSync('sips', ['--resampleHeightWidth', String(size), String(size), outPath], {
    stdio: 'ignore'
  })
}

async function main() {
  if (!fs.existsSync(svgPath)) throw new Error(`Missing ${svgPath}`)
  const svg = fs.readFileSync(svgPath, 'utf-8')

  const iconsetDir = path.join(resourcesDir, 'icon.iconset')
  fs.rmSync(iconsetDir, { recursive: true, force: true })
  fs.mkdirSync(iconsetDir, { recursive: true })

  process.stdout.write(`  rendering master ${MASTER_SIZE}x${MASTER_SIZE}…\n`)
  const masterPng = await renderMasterPng(svg)

  // 1024px master for non-macOS targets and for docs/README use.
  const masterPath = path.join(resourcesDir, 'icon.png')
  fs.writeFileSync(masterPath, masterPng)

  for (const slice of ICNS_SLICES) {
    process.stdout.write(`  slicing ${slice.name} (${slice.size}px)…\n`)
    resizeWithSips(masterPath, slice.size, path.join(iconsetDir, slice.name))
  }

  // iconutil is the only supported way to produce a real .icns on macOS.
  if (process.platform === 'darwin') {
    execFileSync('iconutil', [
      '--convert',
      'icns',
      '--output',
      path.join(resourcesDir, 'icon.icns'),
      iconsetDir
    ])
    fs.rmSync(iconsetDir, { recursive: true, force: true })
    console.log('✓ wrote resources/icon.icns')
  } else {
    console.log('! not macOS — left resources/icon.iconset in place (.icns not generated)')
  }

  fs.rmSync(scratchDir, { recursive: true, force: true })
  console.log('✓ wrote resources/icon.png')
  // Sanity check: nativeImage should be able to read what we produced.
  const check = nativeImage.createFromPath(path.join(resourcesDir, 'icon.png'))
  console.log(`  master size: ${JSON.stringify(check.getSize())}`)
}

app.whenReady().then(async () => {
  try {
    await main()
    app.exit(0)
  } catch (err) {
    console.error(err)
    app.exit(1)
  }
})
