import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Layers,
  Lock,
  Mic,
  Share2,
  ShieldCheck,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";

export const metadata = {
  title: "Vipee — AI Video Studio & Multi-Channel Posting Platform",
  description:
    "Generate high-converting eCommerce product videos with AI and publish directly to TikTok and Facebook Reels using official APIs.",
};

function VipeeLogo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 group">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 via-pink-500 to-amber-500 text-white flex items-center justify-center shadow-lg shadow-rose-500/25">
        <Zap className="w-4 h-4 fill-white/25" />
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-base font-black tracking-tight bg-gradient-to-r from-white via-pink-100 to-rose-300 bg-clip-text text-transparent">
          Vipee
        </span>
        <span className="text-[10px] font-medium text-neutral-400">
          AI Video Studio
        </span>
      </div>
    </Link>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-rose-500/30 selection:text-white">
      {/* Top Navbar */}
      <nav className="w-full border-b border-neutral-800/80 bg-neutral-950/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <VipeeLogo />

          <div className="hidden md:flex items-center gap-6 text-xs font-medium text-neutral-400">
            <a href="#features" className="hover:text-white transition">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition">
              How It Works
            </a>
            <a href="#compliance" className="hover:text-white transition">
              API Integration
            </a>
            <a href="#faq" className="hover:text-white transition">
              FAQ
            </a>
            <Link href="/privacy" className="hover:text-white transition">
              Privacy
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 hover:opacity-95 text-white shadow-lg shadow-rose-500/20 transition flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Launch Studio
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-20 md:pt-24 md:pb-28 border-b border-neutral-800/60">
        {/* Ambient Gradient Glows */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-gradient-to-tr from-rose-600/20 via-purple-600/15 to-amber-500/10 blur-[120px] rounded-full pointer-events-none" />

        <div className="max-w-4xl mx-auto px-6 text-center space-y-8 relative z-10">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs font-medium">
            <ShieldCheck className="w-4 h-4 text-rose-400" />
            <span>
              Built with Official TikTok Content Posting API &amp; Meta Graph API
            </span>
          </div>

          {/* Heading */}
          <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white leading-[1.12]">
            Turn Products into Viral Short Videos with{" "}
            <span className="bg-gradient-to-r from-rose-400 via-pink-400 to-amber-300 bg-clip-text text-transparent">
              Generative AI
            </span>
          </h1>

          {/* Subtitle */}
          <p className="text-neutral-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
            Vipee automates your entire short-video commerce pipeline: AI fashion
            try-on &amp; lookbook generation, automated video localization &amp;
            voiceovers, and 24/7 scheduled publishing across TikTok and Facebook
            Reels.
          </p>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              href="/dashboard"
              className="w-full sm:w-auto px-8 py-3.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white shadow-xl shadow-rose-600/25 transition flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              Open AI Video Studio
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/connections"
              className="w-full sm:w-auto px-6 py-3.5 rounded-xl font-semibold text-sm bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-300 hover:text-white transition flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4 text-rose-400" />
              View API Integrations
            </Link>
          </div>

          {/* Security & Compliance Highlights */}
          <div className="pt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-neutral-400 border-t border-neutral-900 mt-10">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Official TikTok &amp; Meta OAuth (No passwords stored)
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Multi-Channel 24/7 Cloud Scheduling
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              GDPR &amp; Full Data Deletion Support
            </span>
          </div>
        </div>
      </section>

      {/* 3-Step Workflow Section */}
      <section
        id="how-it-works"
        className="py-20 border-b border-neutral-800/60 bg-neutral-950/40"
      >
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-rose-400 font-semibold">
              Seamless Workflow
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tight">
              From Product Link to Published Reels &amp; TikTok in 3 Steps
            </h2>
            <p className="text-sm text-neutral-400">
              Eliminate hours of manual editing, voice recording, and file
              transfers.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center font-bold text-base">
                1
              </div>
              <h3 className="text-lg font-bold text-white">
                Import &amp; AI Analysis
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Import products from Shopee/TikTok Shop or source clips. Google
                Gemini multimodal AI extracts key selling points, hooks, and
                faithful localized scripts automatically.
              </p>
              <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-300 font-mono">
                &gt; Extracting visual hooks, script &amp; affiliate metadata...
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-base">
                2
              </div>
              <h3 className="text-lg font-bold text-white">
                AI Video &amp; Neural Dubbing
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Generate 1080×1920 Full HD fashion lookbook reels or localize
                product showcase videos with crisp subtitles, neural voiceovers,
                and clean channel branding.
              </p>
              <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-300 font-mono">
                &gt; Rendered 1080×1920 BT.709 MP4 with synced captions.
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/60 border border-neutral-800/80 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-base">
                3
              </div>
              <h3 className="text-lg font-bold text-white">
                24/7 Multi-Channel Publishing
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Queue videos across multiple Facebook Fanpages and TikTok
                channels. Publish directly to Reels or send straight to TikTok
                Inbox drafts on your daily schedule.
              </p>
              <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-emerald-400 font-mono">
                &gt; TikTok &amp; Meta Reels API: Published 200 OK.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Platform Features */}
      <section id="features" className="py-20 border-b border-neutral-800/60">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-rose-400 font-semibold">
              Cutting-Edge Technology
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tight">
              Engineered for High-Converting Short-Video Commerce
            </h2>
            <p className="text-sm text-neutral-400">
              Every tool built for retention, consistent channel identity, and
              automated multi-platform reach.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-neutral-900/40 border border-neutral-800 space-y-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center">
                <Video className="w-4 h-4" />
              </div>
              <h4 className="text-base font-semibold text-white">
                Full HD 9:16 Video Engine
              </h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Renders crisp 1080×1920 H.264 BT.709 videos tuned specifically
                for TikTok and Meta Reels encoding pipelines with zero watermarks.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/40 border border-neutral-800 space-y-3">
              <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center">
                <Mic className="w-4 h-4" />
              </div>
              <h4 className="text-base font-semibold text-white">
                Natural Neural Voiceovers
              </h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Faithful script translation paired with studio-grade Vietnamese
                neural voices and synced kinetic subtitles.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/40 border border-neutral-800 space-y-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                <CalendarClock className="w-4 h-4" />
              </div>
              <h4 className="text-base font-semibold text-white">
                24/7 Cloud Queue &amp; Scheduler
              </h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Schedule posts once across multiple Facebook Pages and TikTok
                accounts — cloud cron handles publishing even while you sleep.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/40 border border-neutral-800 space-y-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <h4 className="text-base font-semibold text-white">
                Official OAuth Security
              </h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Uses official TikTok Login Kit and Meta Graph API OAuth. Your
                account passwords are never requested or stored.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/40 border border-neutral-800 space-y-3">
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </div>
              <h4 className="text-base font-semibold text-white">
                Multi-Channel Content Library
              </h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Organize products, affiliate links, captions, and rendered MP4
                assets in one unified cloud library with 1-click publishing.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-neutral-900/40 border border-neutral-800 space-y-3">
              <div className="w-9 h-9 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center">
                <Share2 className="w-4 h-4" />
              </div>
              <h4 className="text-base font-semibold text-white">
                TikTok Inbox &amp; Direct Post
              </h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Push videos directly to creator feeds or send to TikTok Inbox
                drafts so you can attach trending audio and TikTok Shop tags.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Official API Compliance Showcase */}
      <section
        id="compliance"
        className="py-20 border-b border-neutral-800/60 bg-neutral-950/60"
      >
        <div className="max-w-5xl mx-auto px-6">
          <div className="p-8 md:p-12 rounded-3xl bg-gradient-to-br from-neutral-900 via-neutral-900/90 to-neutral-950 border border-neutral-800 relative overflow-hidden">
            <div className="max-w-2xl space-y-4 relative z-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-mono">
                <ShieldCheck className="w-4 h-4" />
                TikTok &amp; Meta Developer Platform Guidelines Compliant
              </div>
              <h3 className="text-2xl md:text-3xl font-bold text-white">
                Built Strictly to Support Content Creators &amp; Merchants
              </h3>
              <p className="text-sm text-neutral-300 leading-relaxed">
                Vipee follows official TikTok and Meta developer specifications.
                We respect user privacy, never ask for passwords, and provide
                transparent mechanisms for authorization management and complete
                data deletion.
              </p>
              <div className="pt-4 flex flex-wrap items-center gap-4 text-xs">
                <Link
                  href="/privacy"
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-medium transition inline-flex items-center gap-1.5"
                >
                  Read Privacy Policy
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                </Link>
                <Link
                  href="/terms"
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-medium transition inline-flex items-center gap-1.5"
                >
                  Read Terms of Service
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                </Link>
                <Link
                  href="/data-deletion"
                  className="px-4 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition inline-flex items-center gap-1.5"
                >
                  User Data Deletion Instructions
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-20 border-b border-neutral-800/60">
        <div className="max-w-4xl mx-auto px-6 space-y-12">
          <div className="text-center space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-rose-400 font-semibold">
              FAQ
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tight">
              Frequently Asked Questions
            </h2>
            <p className="text-sm text-neutral-400">
              Clear answers regarding privacy, authorization, and how our
              integrations operate.
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-neutral-900/40 border border-neutral-800/80 space-y-2">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-400 shrink-0" />
                Do I need to give Vipee my TikTok or Facebook password?
              </h4>
              <p className="text-xs md:text-sm text-neutral-400 leading-relaxed pl-6">
                No, never. Authentication is handled entirely through official
                TikTok OAuth and Meta Graph API OAuth flows. We never see,
                collect, or store your account passwords.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-neutral-900/40 border border-neutral-800/80 space-y-2">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-400 shrink-0" />
                What permissions does Vipee request?
              </h4>
              <p className="text-xs md:text-sm text-neutral-400 leading-relaxed pl-6">
                We only request the minimal permissions needed to verify your
                connected channels and publish approved videos: basic profile
                info and video publishing/upload scopes for TikTok and Facebook
                Pages you explicitly authorize.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-neutral-900/40 border border-neutral-800/80 space-y-2">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-400 shrink-0" />
                Can I preview and edit videos before publishing?
              </h4>
              <p className="text-xs md:text-sm text-neutral-400 leading-relaxed pl-6">
                Yes. Every generated or localized video is saved to your Content
                Library where you can watch the full HD preview, edit captions
                and affiliate links, or send it to TikTok Inbox drafts before
                going live.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-neutral-900/40 border border-neutral-800/80 space-y-2">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-400 shrink-0" />
                How can I disconnect my channels and delete my data?
              </h4>
              <p className="text-xs md:text-sm text-neutral-400 leading-relaxed pl-6">
                You can disconnect any TikTok channel or Facebook Page with one
                click inside Vipee Connections, or revoke access directly inside
                your TikTok/Facebook security settings. See our{" "}
                <Link
                  href="/data-deletion"
                  className="text-rose-400 hover:underline"
                >
                  Data Deletion page
                </Link>{" "}
                for full instructions.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Footer Banner */}
      <section className="py-16 bg-gradient-to-b from-neutral-950 to-neutral-900/60 border-b border-neutral-800">
        <div className="max-w-4xl mx-auto px-6 text-center space-y-6">
          <h2 className="text-3xl md:text-4xl font-black text-white">
            Ready to Supercharge Your Video Commerce Pipeline?
          </h2>
          <p className="text-neutral-400 text-sm max-w-xl mx-auto">
            Launch Vipee Studio to generate AI fashion reels, localize product
            videos, and automate multi-channel publishing 24/7.
          </p>
          <div className="pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white shadow-xl shadow-rose-600/30 transition"
            >
              <Sparkles className="w-4 h-4" />
              Start Creating in Studio
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Comprehensive Footer */}
      <footer className="py-12 bg-neutral-950 text-xs text-neutral-500">
        <div className="max-w-6xl mx-auto px-6 grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
          <div className="col-span-2 space-y-4">
            <VipeeLogo />
            <p className="text-xs text-neutral-400 max-w-sm leading-relaxed">
              Vipee AI Video Studio empowers creators and eCommerce brands to
              generate high-performing short videos with multimodal AI and
              official API publishing.
            </p>
            <div className="text-[11px] text-neutral-500">
              © 2026 Vipee Studio · vipee.io.vn
            </div>
          </div>

          <div className="space-y-3">
            <h5 className="font-semibold text-neutral-200 text-xs tracking-wider uppercase">
              Product
            </h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/dashboard" className="hover:text-white transition">
                  AI Video Studio
                </Link>
              </li>
              <li>
                <Link href="/schedule" className="hover:text-white transition">
                  24/7 Scheduler
                </Link>
              </li>
              <li>
                <Link
                  href="/connections"
                  className="hover:text-white transition"
                >
                  Channel Integrations
                </Link>
              </li>
              <li>
                <a href="#features" className="hover:text-white transition">
                  Core Features
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h5 className="font-semibold text-neutral-200 text-xs tracking-wider uppercase">
              Compliance &amp; Legal
            </h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/privacy" className="hover:text-white transition">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-white transition">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link
                  href="/data-deletion"
                  className="hover:text-white transition"
                >
                  Data Deletion
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
