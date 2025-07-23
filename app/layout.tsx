import type { Metadata } from 'next'
import React from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: 'ScrapeAgent - AI-Powered LinkedIn Content Scraper',
  description: 'Intelligent LinkedIn content analysis and scraping platform',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
} 