import { cn } from "@/lib/utils";
import { Marquee } from "@/components/ui/marquee";
import { User } from "lucide-react";

// Things a caller can say to the demo agents, one per language. Real lines the
// agents handle, not endorsements.
const reviews = [
  { name: "Hindi · हिन्दी", username: "Customer support", body: "मेरा ऑर्डर कब तक आएगा? ऑर्डर नंबर 482913 है।", img: "" },
  { name: "Tamil · தமிழ்", username: "Appointment booking", body: "நாளை காலை டாக்டர் மேத்தாவிடம் ஒரு அப்பாயிண்ட்மென்ட் வேண்டும்.", img: "" },
  { name: "English", username: "Payment reminder", body: "Salary comes on the 18th, I will pay then.", img: "" },
  { name: "Marathi · मराठी", username: "Customer support", body: "मला माझी ऑर्डर परत करायची आहे, कशी करू?", img: "" },
  { name: "Telugu · తెలుగు", username: "Appointment booking", body: "రేపు సాయంత్రం ఐదు గంటలకు అపాయింట్‌మెంట్ కావాలి.", img: "" },
  { name: "Bengali · বাংলা", username: "Payment reminder", body: "এই মাসে একটু দেরি হবে, কুড়ি তারিখে দিয়ে দেব।", img: "" },
]

const firstRow = reviews.slice(0, reviews.length / 2)
const secondRow = reviews.slice(reviews.length / 2)

const ReviewCard = ({
  name,
  username,
  body,
}: {
  img: string
  name: string
  username: string
  body: string
}) => {
  return (
    <figure
      className={cn(
        "relative h-full w-64 overflow-hidden rounded-xl border p-4",
        // light styles
        "border-gray-950/[.1] bg-gray-950/[.01]",
        // dark styles
        "dark:border-gray-50/[.1] dark:bg-gray-50/[.10]"
      )}
    >
      <div className="flex flex-row items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-100 border border-zinc-200">
          <User className="h-5 w-5 text-zinc-500" />
        </div>
        <div className="flex flex-col">
          <figcaption className="text-sm font-medium text-zinc-900 dark:text-white">
            {name}
          </figcaption>
          <p className="text-xs font-medium text-zinc-500 dark:text-white/40">{username}</p>
        </div>
      </div>
      <blockquote className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">{body}</blockquote>
    </figure>
  )
}
export function TestimonialsMarquee() {
  return (
    <div className="relative flex w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#F5F7FA] to-white py-16 md:py-24 border-b border-zinc-100">
      <div className="flex flex-col items-center justify-center mb-16">
        <h2 className="text-4xl md:text-5xl font-normal text-zinc-900 tracking-tight text-center">
          Talk to it in six languages
        </h2>
      </div>
      <div 
        className="w-full"
        style={{
          maskImage: 'linear-gradient(to right, transparent, black 15%, black 85%, transparent)',
          WebkitMaskImage: 'linear-gradient(to right, transparent, black 15%, black 85%, transparent)'
        }}
      >
        <Marquee className="[--duration:30s] mb-4">
          {firstRow.map((review) => (
            <ReviewCard key={review.name} {...review} />
          ))}
        </Marquee>
        <Marquee reverse className="[--duration:30s]">
          {secondRow.map((review) => (
            <ReviewCard key={review.name} {...review} />
          ))}
        </Marquee>
      </div>
    </div>
  );
}

