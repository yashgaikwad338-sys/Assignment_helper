'use client'

import { useState, useTransition, useRef } from 'react'
import Link from 'next/link'
import { createEnquiry, uploadEnquiryFile } from '@/app/actions/orders'
import { EnquiryAttachment } from '@/lib/types'

interface PendingFile {
  id: string
  file: File
  name: string
  size: number
  status: 'pending' | 'uploading' | 'uploaded' | 'error'
  error?: string
  attachment?: EnquiryAttachment
}

export default function EnquiryPage() {
  const [enquiryId] = useState(() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'enq-' + Math.random().toString(36).slice(2)))
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [subject, setSubject] = useState('')
  const [pages, setPages] = useState<number | ''>('')
  const [deadline, setDeadline] = useState('')
  const [description, setDescription] = useState('')

  const [files, setFiles] = useState<PendingFile[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [successData, setSuccessData] = useState<{ id: string; subject: string; attachmentsCount: number } | null>(null)

  // Estimated price calculation (standard ₹45/page estimate for preview)
  const estimatedCost = typeof pages === 'number' && pages > 0 ? pages * 45 : null

  const handleFilesSelected = (newFiles: FileList | File[]) => {
    setError(null)
    const fileArray = Array.from(newFiles)
    if (fileArray.length === 0) return

    const prepared: PendingFile[] = fileArray.map((f) => ({
      id: Math.random().toString(36).slice(2),
      file: f,
      name: f.name,
      size: f.size,
      status: 'pending',
    }))

    setFiles((prev) => [...prev, ...prepared])

    // Immediately start uploading each file
    prepared.forEach((pf) => {
      uploadSingleFile(pf)
    })
  }

  const uploadSingleFile = async (pf: PendingFile) => {
    // Client-side quick check
    const extMatch = pf.name.match(/\.([a-zA-Z0-9]+)$/)
    const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : ''
    const allowed = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png']
    if (!allowed.includes(ext)) {
      setFiles((prev) =>
        prev.map((f) => (f.id === pf.id ? { ...f, status: 'error', error: `Unsupported format (${ext}). Allowed: PDF, DOC, DOCX, JPG, PNG` } : f))
      )
      return
    }

    if (pf.size > 25 * 1024 * 1024) {
      setFiles((prev) =>
        prev.map((f) => (f.id === pf.id ? { ...f, status: 'error', error: 'File size exceeds 25 MB limit.' } : f))
      )
      return
    }

    setFiles((prev) =>
      prev.map((f) => (f.id === pf.id ? { ...f, status: 'uploading' } : f))
    )

    const formData = new FormData()
    formData.append('file', pf.file)
    formData.append('enquiryId', enquiryId)

    const res = await uploadEnquiryFile(formData)

    if (res.success && res.data) {
      setFiles((prev) =>
        prev.map((f) => (f.id === pf.id ? { ...f, status: 'uploaded', attachment: res.data } : f))
      )
    } else {
      setFiles((prev) =>
        prev.map((f) => (f.id === pf.id ? { ...f, status: 'error', error: res.error || 'Upload failed' } : f))
      )
    }
  }

  const handleRemoveFile = (fileId: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== fileId))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Please enter your full name.')
      return
    }

    const cleanPhone = phone.replace(/\D/g, '')
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit phone number.')
      return
    }

    if (!subject.trim()) {
      setError('Please enter the assignment subject.')
      return
    }

    // Check if any file is still uploading
    const stillUploading = files.some((f) => f.status === 'uploading' || f.status === 'pending')
    if (stillUploading) {
      setError('Please wait for files to finish uploading before submitting.')
      return
    }

    // Filter successfully uploaded attachments
    const validAttachments = files
      .filter((f) => f.status === 'uploaded' && f.attachment)
      .map((f) => f.attachment!)

    startTransition(async () => {
      try {
        const res = await createEnquiry({
          enquiryId,
          customerName: name.trim(),
          customerPhone: cleanPhone,
          customerEmail: email.trim() || undefined,
          subject: subject.trim(),
          estimatedPages: typeof pages === 'number' && pages > 0 ? pages : undefined,
          requestedDeadline: deadline ? new Date(deadline).toISOString() : undefined,
          description: description.trim() || undefined,
          attachments: validAttachments,
        })

        if (!res.success) {
          setError(res.error || 'Failed to submit enquiry. Please try again.')
          return
        }

        setSuccessData({
          id: (res.data as any)?.id || enquiryId,
          subject: subject.trim(),
          attachmentsCount: validAttachments.length,
        })
      } catch (err: any) {
        setError(err.message || 'An unexpected error occurred.')
      }
    })
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm">
              AH
            </span>
            <span className="font-bold text-slate-800 text-base">Assignment Helper</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/track"
              className="text-sm font-semibold text-slate-600 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Track Order
            </Link>
            <Link
              href="/"
              className="text-sm font-medium text-slate-500 hover:text-slate-800 transition-colors"
            >
              Home
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-10">
        {successData ? (
          <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-8 text-center">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-2xl mx-auto mb-4 font-bold">
              ✓
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Enquiry Received!</h1>
            <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
              Thank you, <strong className="text-slate-800">{name}</strong>! Your enquiry for{' '}
              <strong className="text-slate-800">{successData.subject}</strong> has been logged.
            </p>

            <div className="mt-6 p-4 bg-slate-50 border border-slate-200 rounded-xl text-left text-xs text-slate-600 space-y-2">
              {successData.id && successData.id !== 'Submitted' && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Enquiry Ref ID:</span>
                  <span className="font-mono font-medium text-slate-800">{successData.id}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">Phone Number:</span>
                <span className="font-medium text-slate-700">{phone}</span>
              </div>
              {estimatedCost && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Approximate Estimate:</span>
                  <span className="font-semibold text-emerald-600">~ ₹{estimatedCost.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">Files Attached:</span>
                <span className="font-medium text-indigo-600 font-semibold">{successData.attachmentsCount} file(s) uploaded</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Next Step:</span>
                <span className="font-medium text-slate-700">Manager quote via WhatsApp in 30 mins</span>
              </div>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href="/track"
                className="py-2.5 px-5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors"
              >
                Go to Order Tracker
              </Link>
              <button
                onClick={() => {
                  setSuccessData(null)
                  setName('')
                  setPhone('')
                  setEmail('')
                  setSubject('')
                  setPages('')
                  setDeadline('')
                  setDescription('')
                  setFiles([])
                }}
                className="py-2.5 px-5 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-xl text-sm font-medium transition-colors"
              >
                Submit Another Enquiry
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
            <div className="mb-6">
              <div className="inline-block px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-2">
                Fast & Transparent Quotes
              </div>
              <h1 className="text-2xl font-black text-slate-900">Request Assignment Quote</h1>
              <p className="text-xs text-slate-500 mt-1">
                Fill in your details below and attach your question paper or guideline scans. Our Pune operations team will review requirements and send your final quote.
              </p>
            </div>

            {error && (
              <div className="mb-6 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium flex items-center gap-2">
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Your Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Patil"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    WhatsApp Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile (e.g. 9822012345)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Email Address <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="rahul@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Subject / Topic <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Engineering Mechanics Lab"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Estimated Page Count
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={pages}
                    onChange={(e) => setPages(e.target.value ? parseInt(e.target.value, 10) : '')}
                    placeholder="e.g. 25"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Requested Submission Date
                  </label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Estimate preview banner */}
              {estimatedCost && (
                <div className="p-3.5 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-indigo-900">Estimated Cost: </span>
                    <span className="text-indigo-700">~ ₹{estimatedCost.toLocaleString('en-IN')} (at avg ₹45/page)</span>
                  </div>
                  <span className="text-[11px] text-indigo-500">Final quote confirmed after review</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Assignment Details & Formatting Instructions
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mention college name, sheet type (ruled/plain), pen ink (black/blue), diagrams required, etc."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {/* Secure Customer File Attachments Section */}
              <div className="pt-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Attach Assignment Briefs / Question Papers / References
                </label>

                {/* Dropzone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                    setIsDragging(true)
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setIsDragging(false)
                    if (e.dataTransfer.files) {
                      handleFilesSelected(e.dataTransfer.files)
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-indigo-500 bg-indigo-50/50'
                      : 'border-slate-200 hover:border-indigo-300 bg-slate-50/50 hover:bg-slate-50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    onChange={(e) => {
                      if (e.target.files) {
                        handleFilesSelected(e.target.files)
                        e.target.value = ''
                      }
                    }}
                    className="hidden"
                  />
                  <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2 text-lg">
                    📁
                  </div>
                  <p className="text-xs font-semibold text-slate-700">
                    Click to browse or drag and drop your files here
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    PDF, DOCX, DOC, JPG, PNG (Max 25 MB per file)
                  </p>
                </div>

                {/* File list */}
                {files.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {files.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <span className="text-base">
                            {f.name.endsWith('.pdf') ? '📄' : f.name.match(/\.(jpg|jpeg|png)$/i) ? '🖼️' : '📝'}
                          </span>
                          <div className="truncate">
                            <p className="font-medium text-slate-800 truncate">{f.name}</p>
                            <p className="text-[10px] text-slate-400">
                              {(f.size / 1024).toFixed(1)} KB
                              {f.status === 'uploading' && ' • Uploading...'}
                              {f.status === 'uploaded' && ' • ✓ Ready'}
                              {f.status === 'error' && ` • ⚠️ ${f.error}`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {f.status === 'uploading' && (
                            <span className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                          )}
                          {f.status === 'uploaded' && (
                            <span className="text-emerald-600 font-bold">✓</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(f.id)}
                            className="text-slate-400 hover:text-rose-600 font-bold px-1.5 py-0.5 rounded transition-colors"
                            title="Remove file"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isPending || files.some((f) => f.status === 'uploading')}
                  className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white font-bold text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
                >
                  {isPending ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Submitting Enquiry...
                    </>
                  ) : (
                    'Submit Enquiry for Free Quote →'
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  )
}
