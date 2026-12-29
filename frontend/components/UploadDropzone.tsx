'use client'

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react'
import { motion } from 'framer-motion'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { defaultTransition } from '@/lib/motion'
import { cn } from '@/lib/utils'

const MAX_FILE_SIZE = 5 * 1024 * 1024

type UploadDropzoneProps = {
  onFileSelect: (file: File) => void
  isLoading: boolean
}

export function UploadDropzone({ onFileSelect, isLoading }: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  const isInteractive = !previewUrl && !isLoading

  function openFilePicker() {
    if (isLoading) return
    inputRef.current?.click()
  }

  function selectFile(nextFile: File) {
    if (!nextFile.type.startsWith('image/')) {
      setError('Only image files are supported. Try a PNG, JPG, or WEBP screenshot.')
      return
    }
    if (nextFile.size > MAX_FILE_SIZE) {
      setError('That file is over 5MB. Choose a smaller screenshot.')
      return
    }
    setError(null)
    setFile(nextFile)
    onFileSelect(nextFile)
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0]
    if (nextFile) selectFile(nextFile)
    event.target.value = ''
  }

  function handleContainerClick() {
    if (!isInteractive) return
    openFilePicker()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openFilePicker()
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (isLoading) return
    event.dataTransfer.dropEffect = 'copy'
    setIsDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setIsDragging(false)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    if (isLoading) return
    const nextFile = event.dataTransfer.files?.[0]
    if (nextFile) selectFile(nextFile)
  }

  return (
    <div
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      aria-label={isInteractive ? 'Upload a screenshot' : undefined}
      aria-busy={isLoading}
      onClick={handleContainerClick}
      onKeyDown={handleKeyDown}
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'relative flex min-h-[320px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-white/10 bg-white/[0.02] p-6 text-center backdrop-blur-xl transition-all duration-300 sm:p-8',
        'focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none',
        isInteractive && 'cursor-pointer',
        isDragging
          ? 'scale-[1.01] border-indigo-400 bg-indigo-500/[0.06] shadow-lg shadow-indigo-500/10'
          : 'hover:border-indigo-500/40 hover:bg-indigo-500/[0.03] hover:shadow-lg hover:shadow-indigo-500/10',
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleInputChange}
        onClick={(event) => event.stopPropagation()}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      {previewUrl ? (
        <div className="flex w-full flex-col items-center gap-4">
          <img
            src={previewUrl}
            alt={file ? `Preview of ${file.name}` : 'Selected screenshot preview'}
            className="max-h-[200px] w-auto max-w-full rounded-xl border border-white/10 object-contain shadow-lg"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(event) => {
              event.stopPropagation()
              openFilePicker()
            }}
            className="text-zinc-400 hover:bg-white/[0.06] hover:text-white"
          >
            Change file
          </Button>
        </div>
      ) : (
        <>
          <motion.div
            whileHover={{ scale: 1.06 }}
            transition={defaultTransition}
            className="flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-500/20 to-violet-500/20"
          >
            <Upload aria-hidden="true" className="size-7 text-indigo-300" />
          </motion.div>
          <p className="mt-5 text-lg font-medium text-white">Drop your screenshot here</p>
          <p className="mt-1.5 text-sm text-balance text-zinc-500">
            or click to browse · PNG, JPG, WEBP · max 5MB
          </p>
        </>
      )}

      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      ) : null}

      {isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-10 flex items-center justify-center gap-3 rounded-2xl bg-zinc-950/75 backdrop-blur-md"
        >
          <motion.span
            aria-hidden="true"
            className="size-2.5 rounded-full bg-indigo-500 shadow-[0_0_16px_rgba(99,102,241,0.9)]"
            animate={{ scale: [1, 1.4, 1], opacity: [0.65, 1, 0.65] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <span className="text-sm text-zinc-300">Gemma 4 is analyzing...</span>
        </div>
      ) : null}
    </div>
  )
}

export type { UploadDropzoneProps }
