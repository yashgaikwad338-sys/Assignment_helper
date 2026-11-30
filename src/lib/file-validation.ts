/**
 * Strict file validation utilities for customer and writer uploads.
 * Enforces magic byte signatures, deep DOCX OOXML structure inspection,
 * ZIP bomb decompression protections, allowed MIME types, and maximum size limits.
 */

export interface FileValidationResult {
  valid: boolean
  error?: string
  detectedType?: string
  sanitizedFileName?: string
}

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024 // 25 MB
export const MAX_DECOMPRESSED_DOCX_BYTES = 60 * 1024 * 1024 // 60 MB safety ceiling
export const MAX_COMPRESSION_RATIO = 50 // 50:1 zip bomb ratio ceiling

export const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'] as const

/**
 * Validates a file by inspecting its header magic bytes and structure.
 * Never trusts client-reported MIME type or extension alone.
 */
export async function validateFileMagicBytes(file: File | Blob, originalFileName: string): Promise<FileValidationResult> {
  // 1. Size check
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 25 MB limit.`,
    }
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'File is empty (0 bytes).',
    }
  }

  // 2. Extension check
  const extMatch = originalFileName.match(/\.([a-zA-Z0-9]+)$/)
  if (!extMatch) {
    return {
      valid: false,
      error: 'File must have a valid extension (.pdf, .doc, .docx, .jpg, .jpeg, .png).',
    }
  }
  const ext = `.${extMatch[1].toLowerCase()}`
  if (!ALLOWED_EXTENSIONS.includes(ext as any)) {
    return {
      valid: false,
      error: `Unsupported file extension "${ext}". Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}.`,
    }
  }

  // 3. Inspect magic bytes from the first 512 bytes
  const headerSlice = await file.slice(0, 512).arrayBuffer()
  const bytes = new Uint8Array(headerSlice)

  // Magic byte checks:
  // PDF: %PDF- (0x25, 0x50, 0x44, 0x46)
  const isPdf = bytes.length >= 4 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46

  // PNG: \x89PNG\r\n\x1a\n (0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
  const isPng = bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
    bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A

  // JPEG: 0xFF, 0xD8, 0xFF
  const isJpg = bytes.length >= 3 &&
    bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF

  // DOC (legacy binary compound file): 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1
  const isDoc = bytes.length >= 8 &&
    bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0 &&
    bytes[4] === 0xA1 && bytes[5] === 0xB1 && bytes[6] === 0x1A && bytes[7] === 0xE1

  // ZIP signature for DOCX: PK\x03\x04
  const isZip = bytes.length >= 4 &&
    bytes[0] === 0x50 && bytes[1] === 0x4B &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))

  let detectedType: string | null = null

  if (isPdf && ext === '.pdf') {
    detectedType = 'application/pdf'
  } else if (isPng && ext === '.png') {
    detectedType = 'image/png'
  } else if (isJpg && (ext === '.jpg' || ext === '.jpeg')) {
    detectedType = 'image/jpeg'
  } else if (isDoc && ext === '.doc') {
    detectedType = 'application/msword'
  } else if (isZip && ext === '.docx') {
    // Perform deep structural validation of DOCX without filesystem extraction
    const docxValidation = await validateDocxStructure(file)
    if (!docxValidation.valid) {
      return {
        valid: false,
        error: docxValidation.error || 'Invalid or malformed DOCX file structure.',
      }
    }
    detectedType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }

  if (!detectedType) {
    return {
      valid: false,
      error: `File signature mismatch for "${originalFileName}". The file content does not match its ${ext} extension.`,
    }
  }

  // 4. Sanitize file name (alphanumeric, dots, dashes, underscores only)
  const baseName = originalFileName.replace(/\.[^/.]+$/, '')
  const safeBase = baseName.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80)
  const sanitizedFileName = `${safeBase}${ext}`

  return {
    valid: true,
    detectedType,
    sanitizedFileName,
  }
}

/**
 * In-memory structural validation for DOCX archives.
 * Validates OOXML mandatory entries ([Content_Types].xml, word/)
 * and protects against ZIP bombs by checking decompressed size headers.
 * Zero filesystem extraction.
 */
async function validateDocxStructure(file: File | Blob): Promise<{ valid: boolean; error?: string }> {
  try {
    const fullBuffer = await file.arrayBuffer()
    const data = new Uint8Array(fullBuffer)

    let offset = 0
    let hasContentTypes = false
    let hasWordDirectory = false
    let totalUncompressedSize = 0
    let totalCompressedSize = 0
    let entryCount = 0

    // Parse ZIP Local File Headers: PK\x03\x04 (0x04034b50)
    while (offset + 30 <= data.length) {
      if (
        data[offset] === 0x50 &&
        data[offset + 1] === 0x4b &&
        data[offset + 2] === 0x03 &&
        data[offset + 3] === 0x04
      ) {
        entryCount++
        if (entryCount > 500) {
          return { valid: false, error: 'DOCX archive contains too many entries (> 500).' }
        }

        const compressedSize =
          data[offset + 18] |
          (data[offset + 19] << 8) |
          (data[offset + 20] << 16) |
          (data[offset + 21] << 24)

        const uncompressedSize =
          data[offset + 22] |
          (data[offset + 23] << 8) |
          (data[offset + 24] << 16) |
          (data[offset + 25] << 24)

        const fileNameLength = data[offset + 26] | (data[offset + 27] << 8)
        const extraFieldLength = data[offset + 28] | (data[offset + 29] << 8)

        totalCompressedSize += compressedSize
        totalUncompressedSize += uncompressedSize

        // ZIP Bomb Protection
        if (totalUncompressedSize > MAX_DECOMPRESSED_DOCX_BYTES) {
          return {
            valid: false,
            error: `DOCX uncompressed size exceeds safety limit (${(MAX_DECOMPRESSED_DOCX_BYTES / (1024 * 1024)).toFixed(0)} MB). Potential ZIP bomb rejected.`,
          }
        }

        if (compressedSize > 0 && uncompressedSize / Math.max(1, compressedSize) > MAX_COMPRESSION_RATIO) {
          return {
            valid: false,
            error: 'Suspiciously high compression ratio detected. Potential ZIP bomb rejected.',
          }
        }

        const nameStart = offset + 30
        const nameEnd = nameStart + fileNameLength
        if (nameEnd <= data.length) {
          const entryName = new TextDecoder('utf-8', { fatal: false }).decode(
            data.subarray(nameStart, nameEnd)
          )

          if (entryName.includes('[Content_Types].xml')) {
            hasContentTypes = true
          }
          if (entryName.startsWith('word/') || entryName.includes('word/document.xml')) {
            hasWordDirectory = true
          }
        }

        // Advance to next header
        offset = nameEnd + extraFieldLength + compressedSize
      } else {
        // Search next occurrence of PK
        offset++
      }
    }

    if (!hasContentTypes || !hasWordDirectory) {
      return {
        valid: false,
        error: 'DOCX validation failed: missing mandatory OOXML structures ([Content_Types].xml and word/document.xml).',
      }
    }

    return { valid: true }
  } catch (err: any) {
    return { valid: false, error: `DOCX structure parsing failed: ${err.message}` }
  }
}
