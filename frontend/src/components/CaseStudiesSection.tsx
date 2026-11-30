import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export const CaseStudiesSection: React.FC<{ onGetStarted?: () => void }> = ({ onGetStarted }) => {
  return (
    <section className="bg-white py-24 md:py-32 px-6 lg:px-20 relative z-10">
      <div className="max-w-7xl mx-auto">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-20 gap-8">
          <div className="max-w-2xl">
            <span className="text-blue-600 font-bold text-sm tracking-wide uppercase mb-4 block">How it works</span>
            <h2 className="text-4xl md:text-5xl lg:text-6xl font-normal text-zinc-900 tracking-tight leading-tight">
              Your own voice agent<br/>in three steps
            </h2>
          </div>
          <div className="max-w-md flex flex-col items-start md:items-end gap-6">
            <Button asChild variant="default" className="bg-[#0A1128] hover:bg-[#0A1128]/90 text-white rounded-full px-6 py-5">
              <Link to="/endpoints" onClick={(e) => { if (onGetStarted) { e.preventDefault(); onGetStarted(); } }}>Get Your API Key</Link>
            </Button>
            <p className="text-zinc-600 text-lg md:text-right">
              Describe the agent in plain words, test it in the browser, then connect from your own app over one WebSocket.
            </p>
          </div>
        </div>

        {/* Stacked Cards Container */}
        <div className="flex flex-col gap-6 md:gap-10 pb-24 max-w-5xl mx-auto">
          
          {/* Card 1 */}
          <div className="sticky top-24 w-full rounded-2xl bg-[#F8F9FA] p-8 md:p-14 flex flex-col justify-start items-start text-left border border-black/5 shadow-sm z-10">
            <span className="text-4xl font-serif text-zinc-900 leading-none mb-4">01</span>
            <h3 className="text-xl md:text-4xl lg:text-[2.75rem] leading-[1.15] tracking-tight text-zinc-900 font-serif max-w-4xl">
              Add your Deepgram, Groq and Cartesia keys. Each one is checked with its provider and stored encrypted.
            </h3>
          </div>

          {/* Card 2 */}
          <div className="sticky top-32 w-full rounded-2xl bg-[#0A1128] p-8 md:p-14 flex flex-col justify-start items-start text-left border border-white/10 shadow-xl z-20">
            <span className="text-4xl font-serif text-white leading-none mb-4">02</span>
            <h3 className="text-3xl md:text-4xl lg:text-[2.75rem] leading-[1.15] tracking-tight text-white font-serif font-normal max-w-4xl">
              Create an endpoint: instructions, a language and a voice. Copy its key, shown once.
            </h3>
          </div>

          {/* Card 3 */}
          <div className="sticky top-40 w-full rounded-2xl bg-blue-600 p-8 md:p-14 flex flex-col justify-start items-start text-left border border-white/10 shadow-2xl z-30">
            <span className="text-4xl font-serif text-white leading-none mb-4">03</span>
            <h3 className="text-3xl md:text-4xl lg:text-[2.75rem] leading-[1.15] tracking-tight text-white font-serif font-normal max-w-4xl">
              Connect to /api/v1/s2s, stream the caller’s audio in, and play your agent’s voice back.
            </h3>
          </div>

        </div>
      </div>
    </section>
  );
};
