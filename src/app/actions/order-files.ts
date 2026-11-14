'use server'

import { createClient } from '@/lib/supabase/server'
import { getUserProfile } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { OrderFile, OrderFileType } from '@/lib/types'
import { isDemoMode } from '@/lib/demo'
import { ActionResult } from './orders'

const ALLOWED_FILE_TYPES: OrderFileType[] = [
  'instruction',
  'reference',
  'submission',
  'quality_check',
  'delivery',
]

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.doc', '.jpg', '.jpeg', '.png', '.zip', '.txt']

export async function getOrderFiles(orderId: string): Promise<ActionResult<OrderFile[]>> {
  try {
    const profile = await getUserProfile()
    if (!profile) {
      return { success: false, error: 'Unauthorized: Authentication required to view order files.', data: [] }
    }

    if (isDemoMode()) {
      const demoFiles: OrderFile[] = [
        {
          id: 'file-demo-1',
          order_id: orderId,
          uploaded_by: 'demo-admin-uuid-00000000',
          file_type: 'instruction',
          file_name: 'assignment_guidelines_sppu.pdf',
          storage_path: '/uploads/demo/assignment_guidelines_sppu.pdf',
          created_at: new Date(Date.now() - 3600 * 1000 * 24).toISOString(),
          uploader: {
            full_name: 'Pooja (Operations Manager)',
            role: 'admin',
          },
        },
        {
          id: 'file-demo-2',
          order_id: orderId,
          uploaded_by: 'demo-writer-uuid-11111111',
          file_type: 'submission',
          file_name: 'pages_1_to_28_draft_scans.pdf',
          storage_path: '/uploads/demo/pages_1_to_28_draft_scans.pdf',
          created_at: new Date(Date.now() - 3600 * 1000 * 4).toISOString(),
          uploader: {
            full_name: 'Amit Sharma (Senior Engineering Writer)',
            role: 'writer',
          },
        },
      ]
      return { success: true, data: demoFiles }
    }

    const supabase = await createClient()

    // Authorization & Scope Enforcement
    if (profile.role === 'writer') {
      // Find writer record linked to profile
      const { data: writer } = await supabase
        .from('writers')
        .select('id')
        .eq('profile_id', profile.id)
        .single()

      if (!writer) {
        return { success: false, error: 'Writer account not found.', data: [] }
      }

      // Check order assignment
      const { data: order } = await supabase
        .from('orders')
        .select('writer_id')
        .eq('id', orderId)
        .single()

      if (!order || order.writer_id !== writer.id) {
        return { success: false, error: 'Unauthorized: You are not assigned to this order.', data: [] }
      }

      // Writers can only access instructions, references, and submissions
      const { data: writerFiles, error: wErr } = await supabase
        .from('order_files')
        .select(`
          *,
          uploader:profiles(full_name, role)
        `)
        .eq('order_id', orderId)
        .in('file_type', ['instruction', 'reference', 'submission'])
        .order('created_at', { ascending: false })

      if (wErr) {
        return { success: false, error: wErr.message, data: [] }
      }

      return { success: true, data: (writerFiles || []) as OrderFile[] }
    }

    // Admins see all files on the order
    const { data, error } = await supabase
      .from('order_files')
      .select(`
        *,
        uploader:profiles(full_name, role)
      `)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, error: error.message, data: [] }
    }

    return { success: true, data: (data || []) as OrderFile[] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch order files', data: [] }
  }
}

export async function attachOrderFile(input: {
  orderId: string
  fileType: OrderFileType
  fileName: string
  storagePath: string
}): Promise<ActionResult<OrderFile>> {
  try {
    const profile = await getUserProfile()
    if (!profile) {
      return { success: false, error: 'Unauthorized: User session required.' }
    }

    if (!input.orderId || !input.fileName?.trim() || !input.storagePath?.trim()) {
      return { success: false, error: 'Order ID, file name, and storage path are required.' }
    }

    if (!ALLOWED_FILE_TYPES.includes(input.fileType)) {
      return { success: false, error: `Invalid file type: ${input.fileType}` }
    }

    // Extension validation
    const ext = input.fileName.slice(input.fileName.lastIndexOf('.')).toLowerCase()
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return {
        success: false,
        error: `File type ${ext} not allowed. Permitted formats: ${ALLOWED_EXTENSIONS.join(', ')}`,
      }
    }

    if (isDemoMode()) {
      const demoCreated: OrderFile = {
        id: `file-demo-${Date.now()}`,
        order_id: input.orderId,
        uploaded_by: profile.id,
        file_type: input.fileType,
        file_name: input.fileName.trim(),
        storage_path: input.storagePath.trim(),
        created_at: new Date().toISOString(),
        uploader: {
          full_name: profile.full_name,
          role: profile.role,
        },
      }
      return { success: true, data: demoCreated }
    }

    const supabase = await createClient()

    // Writer restriction: Writers can only upload 'submission' files for their assigned orders
    if (profile.role === 'writer') {
      if (input.fileType !== 'submission') {
        return { success: false, error: 'Writers can only upload submission files.' }
      }

      const { data: writer } = await supabase
        .from('writers')
        .select('id')
        .eq('profile_id', profile.id)
        .single()

      const { data: order } = await supabase
        .from('orders')
        .select('writer_id, status')
        .eq('id', input.orderId)
        .single()

      if (!order || order.writer_id !== writer?.id) {
        return { success: false, error: 'Unauthorized: You are not assigned to this order.' }
      }

      if (!['allocated', 'in_progress'].includes(order.status)) {
        return { success: false, error: `Cannot upload submission: Order is already in status '${order.status}'.` }
      }
    }

    const { data, error } = await supabase
      .from('order_files')
      .insert({
        order_id: input.orderId,
        uploaded_by: profile.id,
        file_type: input.fileType,
        file_name: input.fileName.trim(),
        storage_path: input.storagePath.trim(),
      })
      .select(`
        *,
        uploader:profiles(full_name, role)
      `)
      .single()

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to attach order file.' }
    }

    // Add status history entry
    await supabase.from('order_status_history').insert({
      order_id: input.orderId,
      new_status: 'file_attached',
      changed_by: profile.id,
      note: `Attached ${input.fileType} file: ${input.fileName.trim()}`,
    })

    revalidatePath('/admin/orders')
    revalidatePath('/writer')
    return { success: true, data: data as OrderFile }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to attach order file.' }
  }
}

export async function deleteOrderFile(fileId: string): Promise<ActionResult<void>> {
  try {
    const profile = await getUserProfile()
    if (!profile) {
      return { success: false, error: 'Unauthorized: User session required.' }
    }

    if (isDemoMode()) {
      return { success: true }
    }

    const supabase = await createClient()

    // Fetch file to check permissions
    const { data: file, error: fetchErr } = await supabase
      .from('order_files')
      .select('id, uploaded_by, order_id, file_type')
      .eq('id', fileId)
      .single()

    if (fetchErr || !file) {
      return { success: false, error: 'File record not found.' }
    }

    // Admins can delete any file; writers can only delete their own submissions before delivery
    if (profile.role !== 'admin') {
      if (file.uploaded_by !== profile.id) {
        return { success: false, error: 'Unauthorized: Only admins or the uploader can delete files.' }
      }

      // Check if order has progressed to completed/delivered
      const { data: order } = await supabase
        .from('orders')
        .select('status')
        .eq('id', file.order_id)
        .single()

      if (['delivered', 'completed'].includes(order?.status)) {
        return { success: false, error: 'Cannot delete files from completed or delivered orders.' }
      }
    }

    const { error: delErr } = await supabase
      .from('order_files')
      .delete()
      .eq('id', fileId)

    if (delErr) {
      return { success: false, error: delErr.message }
    }

    revalidatePath('/admin/orders')
    revalidatePath('/writer')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete order file.' }
  }
}

// P0 Secure Short-Lived Signed Download URL Generator
export async function getOrderFileSignedUrl(
  fileId: string
): Promise<ActionResult<{ signedUrl: string; fileName: string }>> {
  try {
    const profile = await getUserProfile()
    if (!profile) {
      return { success: false, error: 'Unauthorized: Authentication required.' }
    }

    if (isDemoMode()) {
      return {
        success: true,
        data: {
          signedUrl: `/demo/preview/${fileId}`,
          fileName: 'assignment_file.pdf',
        },
      }
    }

    const supabase = await createClient()

    // 1. Fetch file record
    const { data: file, error: fetchErr } = await supabase
      .from('order_files')
      .select('id, order_id, file_name, storage_path, file_type')
      .eq('id', fileId)
      .single()

    if (fetchErr || !file) {
      return { success: false, error: 'File record not found.' }
    }

    // 2. Authorization check
    if (profile.role === 'writer') {
      const { data: writer } = await supabase
        .from('writers')
        .select('id')
        .eq('profile_id', profile.id)
        .single()

      const { data: order } = await supabase
        .from('orders')
        .select('writer_id')
        .eq('id', file.order_id)
        .single()

      if (!order || order.writer_id !== writer?.id) {
        return { success: false, error: 'Unauthorized: You are not assigned to this order.' }
      }

      if (!['instruction', 'reference', 'submission'].includes(file.file_type)) {
        return { success: false, error: 'Unauthorized: Access restricted to instruction, reference, and submission files.' }
      }
    }

    // 3. Generate short-lived signed download URL (valid for 300 seconds / 5 minutes)
    const { data: signedData, error: signErr } = await supabase.storage
      .from('order-files')
      .createSignedUrl(file.storage_path, 300)

    if (signErr || !signedData?.signedUrl) {
      return { success: false, error: `Failed to create signed URL: ${signErr?.message}` }
    }

    return {
      success: true,
      data: {
        signedUrl: signedData.signedUrl,
        fileName: file.file_name,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error generating download link.' }
  }
}
