import { useEffect, useRef, useState } from 'react'
import { ESPLoader, Transport, type IEspLoaderTerminal } from 'esptool-js'
import { Cpu, Download, KeyRound, Play, Plug, RefreshCw, Terminal, Upload, Wifi, Zap } from 'lucide-react'

interface UsbFlasherPanelProps {
  defaultCloudUrl: string
  defaultDeviceUid: string
  defaultDeviceSecret: string
  onToast: (msg: string) => void
}

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>
  close(): Promise<void>
  readable: ReadableStream<Uint8Array> | null
  writable: WritableStream<Uint8Array> | null
}

function getSerialApi(): { requestPort(): Promise<SerialPortLike> } | null {
  if (typeof navigator === 'undefined') return null
  const nav = navigator as Navigator & { serial?: { requestPort(): Promise<SerialPortLike> } }
  return nav.serial ?? null
}

export function UsbFlasherPanel({
  defaultCloudUrl,
  defaultDeviceUid,
  defaultDeviceSecret,
  onToast,
}: UsbFlasherPanelProps) {
  const [tab, setTab] = useState<'flash' | 'provision'>('flash')
  const serialSupported = Boolean(getSerialApi())

  // Flasher state
  const [flashLayout, setFlashLayout] = useState<'merged' | 'split'>('merged')
  const [baudrate, setBaudrate] = useState(460800)
  const [eraseAll, setEraseAll] = useState(false)
  const [mergedFile, setMergedFile] = useState<File | null>(null)
  const [bootloaderFile, setBootloaderFile] = useState<File | null>(null)
  const [partitionsFile, setPartitionsFile] = useState<File | null>(null)
  const [appFile, setAppFile] = useState<File | null>(null)
  const [flashing, setFlashing] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [flashLogs, setFlashLogs] = useState<string[]>([])

  // Provisioner / Serial Monitor state
  const [wifiSsid, setWifiSsid] = useState('')
  const [wifiPass, setWifiPass] = useState('')
  const [cloudUrl, setCloudUrl] = useState(defaultCloudUrl)
  const [deviceId, setDeviceId] = useState(defaultDeviceUid)
  const [deviceSecret, setDeviceSecret] = useState(defaultDeviceSecret)
  const [serialConnected, setSerialConnected] = useState(false)
  const [serialLogs, setSerialLogs] = useState<string[]>([])

  const serialPortRef = useRef<SerialPortLike | null>(null)
  const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null)

  useEffect(() => {
    if (defaultCloudUrl) setCloudUrl(defaultCloudUrl)
  }, [defaultCloudUrl])

  useEffect(() => {
    if (defaultDeviceUid) setDeviceId(defaultDeviceUid)
  }, [defaultDeviceUid])

  useEffect(() => {
    if (defaultDeviceSecret) setDeviceSecret(defaultDeviceSecret)
  }, [defaultDeviceSecret])

  useEffect(() => {
    return () => {
      disconnectSerial()
    }
  }, [])

  function appendFlashLog(line: string) {
    setFlashLogs((prev) => [...prev.slice(-80), line])
  }

  function appendSerialLog(line: string) {
    setSerialLogs((prev) => [...prev.slice(-100), line])
  }

  async function handleFlashFirmware() {
    const serialApi = getSerialApi()
    if (!serialApi) {
      onToast('Web Serial is only supported in desktop Chrome, Edge, or Brave.')
      return
    }

    const filesToFlash: { file: File; address: number }[] = []
    if (flashLayout === 'merged') {
      if (!mergedFile) {
        onToast('Select your compiled merged .bin file first.')
        return
      }
      filesToFlash.push({ file: mergedFile, address: 0x0 })
    } else {
      if (!appFile) {
        onToast('Select at least the app .bin file (0x10000).')
        return
      }
      if (bootloaderFile) filesToFlash.push({ file: bootloaderFile, address: 0x0 })
      if (partitionsFile) filesToFlash.push({ file: partitionsFile, address: 0x8000 })
      filesToFlash.push({ file: appFile, address: 0x10000 })
    }

    if (serialConnected) {
      await disconnectSerial()
    }

    setFlashing(true)
    setProgressPct(0)
    setFlashLogs(['Selecting ESP32-S3 USB serial port…'])

    let transport: Transport | null = null
    try {
      const port = await serialApi.requestPort()
      transport = new Transport(port as never, false)

      const terminal: IEspLoaderTerminal = {
        clean: () => setFlashLogs([]),
        writeLine: (data: string) => appendFlashLog(data),
        write: (data: string) => {
          const clean = data.trim()
          if (clean) appendFlashLog(clean)
        },
      }

      const loader = new ESPLoader({
        transport,
        baudrate,
        romBaudrate: 115200,
        terminal,
      })

      appendFlashLog('Connecting to ESP32-S3 bootloader (hold BOOT if needed)…')
      const chip = await loader.main('default_reset')
      appendFlashLog(`Detected chip: ${chip}`)

      const fileArray = await Promise.all(
        filesToFlash.map(async (item) => ({
          address: item.address,
          data: new Uint8Array(await item.file.arrayBuffer()),
        })),
      )

      const totalBytes = fileArray.reduce((sum, f) => sum + f.data.length, 0)
      let completedBytes = 0
      let lastFileIndex = 0

      await loader.writeFlash({
        fileArray,
        flashMode: 'dio',
        flashFreq: '80m',
        flashSize: 'detect',
        eraseAll,
        compress: true,
        reportProgress: (fileIndex, written, total) => {
          if (fileIndex > lastFileIndex) {
            completedBytes += fileArray[lastFileIndex]?.data.length ?? 0
            lastFileIndex = fileIndex
          }
          const pct = Math.min(100, Math.round(((completedBytes + written) / Math.max(1, totalBytes)) * 100))
          setProgressPct(pct)
          if (written === total) {
            appendFlashLog(`Flashed image ${fileIndex + 1}/${fileArray.length} (100%)`)
          }
        },
      })

      appendFlashLog('Resetting ESP32-S3…')
      await loader.after('hard_reset')
      setProgressPct(100)
      appendFlashLog('Firmware flash complete! Switch to USB Provision to configure Wi-Fi & credentials.')
      onToast('ESP32-S3 firmware flashed successfully!')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'USB flash failed.'
      appendFlashLog(`ERROR: ${msg}`)
      onToast(msg)
    } finally {
      if (transport) {
        await transport.disconnect().catch(() => undefined)
      }
      setFlashing(false)
    }
  }

  async function connectSerial() {
    const serialApi = getSerialApi()
    if (!serialApi) {
      onToast('Web Serial is only supported in desktop Chrome, Edge, or Brave.')
      return
    }

    try {
      const port = await serialApi.requestPort()
      await port.open({ baudRate: 115200 })
      serialPortRef.current = port
      setSerialConnected(true)
      appendSerialLog('Connected at 115200 baud.')

      if (port.readable) {
        const reader = port.readable.getReader()
        serialReaderRef.current = reader
        const decoder = new TextDecoder()
        let lineBuf = ''

        ;(async () => {
          try {
            while (true) {
              const { value, done } = await reader.read()
              if (done) break
              if (value) {
                lineBuf += decoder.decode(value, { stream: true })
                const lines = lineBuf.split('\n')
                lineBuf = lines.pop() ?? ''
                for (const l of lines) {
                  const trimmed = l.trim()
                  if (trimmed) appendSerialLog(trimmed)
                }
              }
            }
          } catch {
            // Stream closed on disconnect
          }
        })()
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not open USB serial port.')
    }
  }

  async function disconnectSerial() {
    try {
      if (serialReaderRef.current) {
        await serialReaderRef.current.cancel().catch(() => undefined)
        serialReaderRef.current.releaseLock()
        serialReaderRef.current = null
      }
      if (serialPortRef.current) {
        await serialPortRef.current.close().catch(() => undefined)
        serialPortRef.current = null
      }
    } finally {
      setSerialConnected(false)
    }
  }

  async function sendSerialJson(payload: Record<string, unknown>) {
    const port = serialPortRef.current
    if (!port || !port.writable) {
      onToast('Connect USB Serial first.')
      return
    }
    const writer = port.writable.getWriter()
    try {
      const line = `${JSON.stringify(payload)}\n`
      await writer.write(new TextEncoder().encode(line))
      appendSerialLog(`> ${payload.cmd === 'provision' ? '{"cmd":"provision", ...}' : line.trim()}`)
    } finally {
      writer.releaseLock()
    }
  }

  async function handleProvisionOverUsb() {
    if (!wifiSsid.trim() || !deviceId.trim() || !deviceSecret.trim() || !cloudUrl.trim()) {
      onToast('Fill in Wi-Fi SSID, Cloud URL, Device ID, and Device Secret.')
      return
    }
    await sendSerialJson({
      cmd: 'provision',
      wifiSsid: wifiSsid.trim(),
      wifiPass,
      cloudUrl: cloudUrl.trim(),
      deviceId: deviceId.trim(),
      deviceSecret: deviceSecret.trim(),
    })
    onToast('Provisioning command sent over USB. ESP32 is saving to NVS and rebooting.')
  }

  return (
    <div className="panel flasher-panel">
      <div className="section-heading">
        <div>
          <div className="section-kicker">WEB SERIAL · USB-C</div>
          <h3>ESP32-S3 USB Flasher & Provisioner</h3>
          <p>Flash compiled firmware binaries and push Wi-Fi + Device Credentials to NVS directly from your browser.</p>
        </div>
        <div className="segmented flasher-tabs">
          <button type="button" className={tab === 'flash' ? 'selected' : ''} onClick={() => setTab('flash')}>
            <Zap size={13} /> Flash Firmware
          </button>
          <button type="button" className={tab === 'provision' ? 'selected' : ''} onClick={() => setTab('provision')}>
            <KeyRound size={13} /> USB Provision
          </button>
        </div>
      </div>

      {!serialSupported && (
        <div className="error-note">
          Web Serial API is unavailable in this browser. Use desktop Chrome, Edge, or Brave over localhost or HTTPS.
        </div>
      )}

      {tab === 'flash' ? (
        <div className="flasher-body">
          <div className="two-col-fields">
            <div className="field-block">
              <label>Binary layout (Arduino IDE Export Compiled Binary)</label>
              <select
                value={flashLayout}
                onChange={(e) => setFlashLayout(e.target.value as 'merged' | 'split')}
              >
                <option value="merged">Single merged binary (.merged.bin @ 0x0)</option>
                <option value="split">Split binaries (bootloader + partitions + app)</option>
              </select>
            </div>
            <div className="field-block">
              <label>Flash baud rate</label>
              <select value={String(baudrate)} onChange={(e) => setBaudrate(Number(e.target.value))}>
                <option value="921600">921600 (Fastest)</option>
                <option value="460800">460800 (Recommended)</option>
                <option value="115200">115200 (Most reliable)</option>
              </select>
            </div>
          </div>

          {flashLayout === 'merged' ? (
            <div className="field-block">
              <label>Merged firmware .bin (0x0)</label>
              <input
                type="file"
                accept=".bin"
                onChange={(e) => setMergedFile(e.target.files?.[0] ?? null)}
              />
              <small>In Arduino IDE: Sketch → Export Compiled Binary creates DeskBuddyCloud.ino.merged.bin.</small>
            </div>
          ) : (
            <div className="split-bin-grid">
              <div className="field-block">
                <label>Bootloader .bin (0x0, optional)</label>
                <input type="file" accept=".bin" onChange={(e) => setBootloaderFile(e.target.files?.[0] ?? null)} />
              </div>
              <div className="field-block">
                <label>Partitions .bin (0x8000, optional)</label>
                <input type="file" accept=".bin" onChange={(e) => setPartitionsFile(e.target.files?.[0] ?? null)} />
              </div>
              <div className="field-block">
                <label>App firmware .bin (0x10000, required)</label>
                <input type="file" accept=".bin" onChange={(e) => setAppFile(e.target.files?.[0] ?? null)} />
              </div>
            </div>
          )}

          <div className="flasher-actions">
            <label className="checkbox-inline">
              <input type="checkbox" checked={eraseAll} onChange={(e) => setEraseAll(e.target.checked)} />
              Erase full flash before writing (clears saved NVS Wi-Fi/secrets)
            </label>
            <button
              type="button"
              className="primary-btn"
              disabled={!serialSupported || flashing}
              onClick={handleFlashFirmware}
            >
              <Upload size={14} /> {flashing ? `Flashing ${progressPct}%…` : 'Connect USB & Flash'}
            </button>
          </div>

          {(flashing || progressPct > 0) && (
            <div className="flash-progress-track">
              <div className="flash-progress-bar" style={{ width: `${progressPct}%` }} />
            </div>
          )}

          {flashLogs.length > 0 && (
            <pre className="serial-terminal">{flashLogs.join('\n')}</pre>
          )}
        </div>
      ) : (
        <div className="flasher-body">
          <div className="two-col-fields">
            <div className="field-block">
              <label>
                <Wifi size={12} /> Wi-Fi SSID
              </label>
              <input value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} placeholder="Your 2.4 GHz Wi-Fi name" />
            </div>
            <div className="field-block">
              <label>Wi-Fi Password</label>
              <input
                type="password"
                value={wifiPass}
                onChange={(e) => setWifiPass(e.target.value)}
                placeholder="Wi-Fi password"
              />
            </div>
          </div>

          <div className="field-block">
            <label>Cloud Functions Base URL</label>
            <input
              value={cloudUrl}
              onChange={(e) => setCloudUrl(e.target.value)}
              placeholder="https://YOUR_PROJECT_REF.supabase.co/functions/v1"
            />
          </div>

          <div className="two-col-fields">
            <div className="field-block">
              <label>
                <Cpu size={12} /> Device ID
              </label>
              <input value={deviceId} onChange={(e) => setDeviceId(e.target.value)} placeholder="db_..." />
            </div>
            <div className="field-block">
              <label>
                <KeyRound size={12} /> Device Secret
              </label>
              <input
                type="password"
                value={deviceSecret}
                onChange={(e) => setDeviceSecret(e.target.value)}
                placeholder="dbc_..."
              />
            </div>
          </div>

          <div className="flasher-actions">
            {!serialConnected ? (
              <button type="button" className="outline-btn" disabled={!serialSupported} onClick={connectSerial}>
                <Plug size={14} /> Connect USB Serial (115200)
              </button>
            ) : (
              <button type="button" className="outline-btn" onClick={disconnectSerial}>
                Disconnect USB
              </button>
            )}
            <button
              type="button"
              className="primary-btn"
              disabled={!serialConnected}
              onClick={handleProvisionOverUsb}
            >
              <Download size={14} /> Save to ESP32 NVS & Reboot
            </button>
            <button
              type="button"
              className="outline-btn"
              disabled={!serialConnected}
              onClick={() => sendSerialJson({ cmd: 'status' })}
            >
              <Terminal size={14} /> Read Status
            </button>
            <button
              type="button"
              className="outline-btn"
              disabled={!serialConnected}
              onClick={() => sendSerialJson({ cmd: 'reboot' })}
            >
              <RefreshCw size={14} /> Reboot
            </button>
          </div>

          {serialLogs.length > 0 && (
            <pre className="serial-terminal">{serialLogs.join('\n')}</pre>
          )}
        </div>
      )}
    </div>
  )
}
