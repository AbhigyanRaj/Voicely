import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

const faqs = [
  {
    question: "What is Voicely?",
    answer: "A speech-to-speech API for voice agents. You describe an agent in plain words, pick a language and a voice, and get a key. Your app streams the caller's voice to one WebSocket and plays back the agent's voice, with live transcripts on the same socket."
  },
  {
    question: "What does it cost?",
    answer: "Voicely is free. Your endpoints run on your own Deepgram, Groq and Cartesia accounts, and each provider bills you directly for what your sessions use. The sandbox on this page runs on ours, so you can try it without any keys."
  },
  {
    question: "Which languages does it speak?",
    answer: "English, Hindi, Tamil, Telugu, Marathi and Bengali. You choose one per endpoint, and the agent is told to speak only that language."
  },
  {
    question: "Can it handle being interrupted?",
    answer: "Yes. If the caller talks over the agent, it stops speaking and listens, and your client gets an interrupt event so it can drop the audio it has queued. Coughs and background noise are filtered out so they don't cut it off."
  },
  {
    question: "How fast does it reply?",
    answer: "Speech recognition, the reply and the voice all stream, and the reply starts before the caller has finished. The time from the caller stopping to the first audio of the reply is measured on every turn and published at /api/v1/metrics."
  },
  {
    question: "Can it make phone calls?",
    answer: "Not on its own. Connect it to your own telephony, app or browser client. It accepts 8 kHz mu-law, the format phone lines use, as well as 16-bit PCM."
  }
];

export const FaqSection: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="bg-zinc-50 py-24 md:py-32 px-6 lg:px-20">
      <div className="max-w-4xl mx-auto">
        
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-medium text-zinc-900 tracking-tight mb-6">
            Frequently Asked Questions
          </h2>
          <p className="text-lg text-zinc-600">
            Everything you need to know about the API and what it costs.
          </p>
        </div>

        <div className="flex flex-col border-t border-zinc-200">
          {faqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div key={index} className="border-b border-zinc-200">
                <button
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                  className="w-full flex items-center justify-between py-6 text-left focus:outline-none group"
                >
                  <span className="text-lg md:text-xl font-medium text-zinc-900 group-hover:text-blue-600 transition-colors">
                    {faq.question}
                  </span>
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform duration-300 border border-zinc-200",
                    isOpen ? "rotate-180 bg-blue-600 border-blue-600" : "bg-white"
                  )}>
                    <ChevronDown className={cn("w-4 h-4 transition-colors", isOpen ? "text-white" : "text-zinc-500")} />
                  </div>
                </button>
                <div
                  className={cn(
                    "overflow-hidden transition-all duration-300 ease-in-out",
                    isOpen ? "max-h-[300px] opacity-100 mb-6" : "max-h-0 opacity-0"
                  )}
                >
                  <p className="text-zinc-600 text-lg pr-12">
                    {faq.answer}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        
      </div>
    </section>
  );
};
