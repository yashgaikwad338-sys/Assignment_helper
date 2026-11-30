import { describe, it, expect } from 'vitest'
import { validateFileMagicBytes, MAX_FILE_SIZE_BYTES } from '@/lib/file-validation'

// Helper to construct in-memory test ZIP headers
function createZipWithEntries(entries: Array<{ name: string; uncompressedSize?: number; compressedSize?: number }>): Uint8Array {
  const parts: Uint8Array[] = []
  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name)
    const uSize = entry.uncompressedSize ?? 10
    const cSize = entry.compressedSize ?? 10
    const header = new Uint8Array(30 + nameBytes.length + cSize)
    // PK\x03\x04
    header[0] = 0x50; header[1] = 0x4b; header[2] = 0x03; header[3] = 0x04
    // Compressed size at offset 18
    header[18] = cSize & 0xff; header[19] = (cSize >> 8) & 0xff; header[20] = (cSize >> 16) & 0xff; header[21] = (cSize >> 24) & 0xff
    // Uncompressed size at offset 22
    header[22] = uSize & 0xff; header[23] = (uSize >> 8) & 0xff; header[24] = (uSize >> 16) & 0xff; header[25] = (uSize >> 24) & 0xff
    // Filename length at offset 26
    header[26] = nameBytes.length & 0xff; header[27] = (nameBytes.length >> 8) & 0xff
    // Write name
    header.set(nameBytes, 30)
    // Dummy payload
    header.fill(0x58, 30 + nameBytes.length)
    parts.push(header)
  }
  const totalLen = parts.reduce((acc, p) => acc + p.length, 0)
  const result = new Uint8Array(totalLen)
  let cur = 0
  for (const p of parts) {
    result.set(p, cur)
    cur += p.length
  }
  return result
}

describe('File Validation & Magic Bytes Security', () => {
  it('accepts valid PDF with %PDF- header', async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
    const blob = new Blob([pdfBytes], { type: 'application/pdf' })
    const res = await validateFileMagicBytes(blob, 'Assignment_Brief.pdf')
    expect(res.valid).toBe(true)
    expect(res.detectedType).toBe('application/pdf')
    expect(res.sanitizedFileName).toBe('Assignment_Brief.pdf')
  })

  it('accepts valid PNG image', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
    const blob = new Blob([pngBytes], { type: 'image/png' })
    const res = await validateFileMagicBytes(blob, 'diagram screenshot.png')
    expect(res.valid).toBe(true)
    expect(res.detectedType).toBe('image/png')
    expect(res.sanitizedFileName).toBe('diagram_screenshot.png')
  })

  it('accepts valid JPEG image', async () => {
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
    const blob = new Blob([jpgBytes], { type: 'image/jpeg' })
    const res = await validateFileMagicBytes(blob, 'handwritten-page-1.jpg')
    expect(res.valid).toBe(true)
    expect(res.detectedType).toBe('image/jpeg')
    expect(res.sanitizedFileName).toBe('handwritten-page-1.jpg')
  })

  it('accepts valid DOCX containing [Content_Types].xml and word/document.xml', async () => {
    const docxBytes = createZipWithEntries([
      { name: '[Content_Types].xml', uncompressedSize: 100, compressedSize: 40 },
      { name: 'word/document.xml', uncompressedSize: 500, compressedSize: 150 },
    ])
    const blob = new Blob([docxBytes.buffer as ArrayBuffer])
    const res = await validateFileMagicBytes(blob, 'Project_Proposal.docx')
    expect(res.valid).toBe(true)
    expect(res.detectedType).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    expect(res.sanitizedFileName).toBe('Project_Proposal.docx')
  })

  it('rejects generic ZIP disguised as .docx (missing OOXML structures)', async () => {
    const fakeDocxBytes = createZipWithEntries([
      { name: 'secret_script.sh', uncompressedSize: 50, compressedSize: 20 },
      { name: 'passwords.txt', uncompressedSize: 100, compressedSize: 50 },
    ])
    const blob = new Blob([fakeDocxBytes.buffer as ArrayBuffer])
    const res = await validateFileMagicBytes(blob, 'trojan_archive.docx')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('missing mandatory OOXML structures')
  })

  it('rejects ZIP bomb with massive uncompressed size', async () => {
    const bombBytes = createZipWithEntries([
      { name: '[Content_Types].xml', uncompressedSize: 100, compressedSize: 40 },
      { name: 'word/document.xml', uncompressedSize: 100 * 1024 * 1024, compressedSize: 500 }, // 100MB uncompressed
    ])
    const blob = new Blob([bombBytes.buffer as ArrayBuffer])
    const res = await validateFileMagicBytes(blob, 'zip_bomb.docx')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('safety limit')
  })

  it('rejects disguised executable renamed to .pdf', async () => {
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])
    const blob = new Blob([exeBytes], { type: 'application/pdf' })
    const res = await validateFileMagicBytes(blob, 'malicious_trojan.pdf')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('File signature mismatch')
  })

  it('rejects unsupported file extensions (.exe, .sh, .py)', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'application/x-sh' })
    const res = await validateFileMagicBytes(blob, 'script.sh')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('Unsupported file extension')
  })

  it('rejects empty (0-byte) files', async () => {
    const blob = new Blob([], { type: 'application/pdf' })
    const res = await validateFileMagicBytes(blob, 'empty.pdf')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('empty')
  })

  it('rejects files exceeding 25MB ceiling', async () => {
    const oversizedBlob = {
      size: MAX_FILE_SIZE_BYTES + 1024,
      slice: () => new Blob([]),
    } as unknown as Blob
    const res = await validateFileMagicBytes(oversizedBlob, 'huge_dataset.pdf')
    expect(res.valid).toBe(false)
    expect(res.error).toContain('exceeds the 25 MB limit')
  })
})
