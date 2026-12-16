import type { Paper } from './project'

export interface Size { width: number; height: number }
export interface Frame extends Size { x: number; y: number }

const designSide = 864

export function designSize({ widthMm, heightMm }: Paper): Size {
  const scale = designSide / Math.max(widthMm, heightMm)
  return { width: Math.round(widthMm * scale), height: Math.round(heightMm * scale) }
}

export function fitFrame(width: number, height: number, paper: Paper): Size {
  const compact = width < 600
  const availableWidth = Math.max(1, width - (compact ? 30 : 100))
  const availableHeight = Math.max(1, height - (compact ? 100 : 126))
  const scale = Math.min(availableWidth / paper.widthMm, availableHeight / paper.heightMm)
  return { width: paper.widthMm * scale, height: paper.heightMm * scale }
}
