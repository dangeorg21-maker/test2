import React, { useState } from 'react'
import QnouveauPromoGraphic from './QnouveauPromoGraphic.jsx'

export default function App() {
  const [started, setStarted] = useState(false)

  if (started) {
    return (
      <div className="min-h-screen bg-white text-zinc-800 font-serif flex items-center justify-center p-8">
        <div className="max-w-2xl text-center">
          <h1 className="text-3xl font-bold mb-4">Your test starts here</h1>
          <p className="text-zinc-600">Replace this section with your questionnaire component or link.</p>
        </div>
      </div>
    )
  }

  return <QnouveauPromoGraphic onStart={() => setStarted(true)} />
}
