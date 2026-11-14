import Link from 'next/link'

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50 flex flex-col">
      {/* Top Navigation */}
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-black text-xl shadow-sm">
              AH
            </div>
            <div>
              <span className="font-bold text-slate-900 text-lg leading-tight block">Assignment Helper</span>
              <span className="text-xs text-indigo-600 font-medium tracking-wide">Pune Operations & Tracking</span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <Link
              href="/track"
              className="text-sm font-semibold text-slate-700 hover:text-indigo-600 transition-colors px-3 py-1.5 rounded-lg hover:bg-slate-100"
            >
              Track Order
            </Link>
            <Link
              href="/enquiry"
              className="text-sm font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors px-3 py-1.5 rounded-lg"
            >
              Get Free Quote
            </Link>
            <Link
              href="/login"
              className="text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors border border-slate-200 px-2.5 py-1.5 rounded-md hover:bg-slate-50"
            >
              Staff / Writer Login
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-12 pb-16 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold mb-6">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Pune's Trusted Handwritten Assignment Service
          </div>

          <h1 className="text-4xl sm:text-5xl font-black text-slate-900 tracking-tight leading-tight max-w-3xl mx-auto">
            100% Genuine Handwritten Assignments, Delivered On Time.
          </h1>

          <p className="mt-4 text-lg text-slate-600 max-w-2xl mx-auto">
            For SPPU, COEP, MIT-WPU, Bharati Vidyapeeth, Symbiosis & Pune college students.
            Neat handwriting, accurate diagrams, strict quality checks, and real-time live tracking.
          </p>

          {/* Quick Action Cards */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mx-auto text-left">
            {/* Track Assignment Card */}
            <div className="bg-white p-6 rounded-2xl border-2 border-indigo-100 shadow-sm hover:border-indigo-300 hover:shadow-md transition-all">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-lg mb-4">
                🔍
              </div>
              <h2 className="text-lg font-bold text-slate-900">Track Existing Assignment</h2>
              <p className="text-sm text-slate-500 mt-1 mb-4">
                Already placed an order? Check current stage, writer progress, delivery status & advance balance.
              </p>
              <Link
                href="/track"
                className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-sm transition-colors"
              >
                Track by Order Code or Phone &rarr;
              </Link>
            </div>

            {/* Request Quote Card */}
            <div className="bg-white p-6 rounded-2xl border-2 border-slate-200 shadow-sm hover:border-emerald-300 hover:shadow-md transition-all">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold text-lg mb-4">
                📝
              </div>
              <h2 className="text-lg font-bold text-slate-900">Get a Free Instant Quote</h2>
              <p className="text-sm text-slate-500 mt-1 mb-4">
                Have a new submission? Share your page count, subject & deadline for an upfront fair price.
              </p>
              <Link
                href="/enquiry"
                className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition-colors"
              >
                Submit New Enquiry &rarr;
              </Link>
            </div>
          </div>

          {/* Value Props & Guarantees */}
          <div className="mt-16 border-t border-slate-200 pt-12">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-8">
              Why Pune Students Rely On Assignment Helper
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
              <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm">
                <div className="text-2xl mb-2">✍️</div>
                <h4 className="font-bold text-slate-800 text-base">Verified Neat Handwriting</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Written by dedicated, experienced writers with clean handwriting, clean ruled/plain sheets, and ruled margins.
                </p>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm">
                <div className="text-2xl mb-2">🛡️</div>
                <h4 className="font-bold text-slate-800 text-base">Two-Tier Quality Check</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Every assignment is checked by our manager for page count accuracy, legible handwriting, and complete diagrams before pickup.
                </p>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm">
                <div className="text-2xl mb-2">⚡</div>
                <h4 className="font-bold text-slate-800 text-base">Transparent UPI Payments</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Pay advance via UPI QR or ID. Track claimed and confirmed payments instantly with zero hidden fees.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-400">
        <p>© {new Date().getFullYear()} Assignment Helper Pune Operations. All rights reserved.</p>
        <p className="mt-1">For urgent queries, WhatsApp or Call: +91 98220 99887</p>
      </footer>
    </div>
  )
}
