import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OpeningSplash } from '../components/OpeningSplash';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleSplashComplete = useCallback(() => setShowSplash(false), []);

  useEffect(() => {
    if (videoRef.current && videoRef.current.readyState >= 2) {
      setVideoReady(true);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid official hospital email address.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password, rememberMe);
    } catch (err: any) {
      setError(err?.message || 'Invalid login credentials. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {showSplash && <OpeningSplash onComplete={handleSplashComplete} />}
      <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F5F5F0] overflow-x-hidden">
        {/* Left: Editorial Hospital Spread */}
        <div className="relative lg:col-span-7 min-h-[360px] lg:min-h-screen bg-[#0B1928] overflow-hidden flex flex-col justify-between p-8 sm:p-12 xl:p-16">
          {!videoFailed ? (
            <video
              ref={videoRef}
              className={`absolute inset-0 h-full w-full object-cover scale-[1.01] transition-opacity duration-700 ease-out ${videoReady ? 'opacity-100' : 'opacity-0'
                }`}
              autoPlay
              muted
              loop
              playsInline
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              onError={() => setVideoFailed(true)}
            >
              <source src="/assets/hospital-bg.mp4" type="video/mp4" />
            </video>
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 22% 24%, #176B87 0%, #10243A 56%, #091522 100%)',
              }}
            />
          )}

          {/* Calm monochrome-navy editorial scrim */}
          <div className="absolute inset-0 bg-[#0B1928]/66" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07111C]/94 via-[#0B1928]/30 to-[#07111C]/72" />

          {/* Top Institutional Bar */}
          <div
            style={{ ['--ms-delay' as any]: '0ms' }}
            className="ms-brand-in relative z-10 flex items-center justify-between gap-4 border-b border-white/15 pb-5"
          >
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/blount-logo-white.png"
                alt="Blount Memorial Foundation Hospital"
                className="h-9 w-9 object-contain shrink-0"
              />
              <div className="h-7 w-px bg-white/25" />
              <div className="leading-tight">
                <p className="text-[11.5px] font-semibold tracking-[0.1em] text-white uppercase">
                  Blount Memorial
                </p>
                <p className="font-mono text-[10px] tracking-[0.06em] text-white/65">
                  Foundation Hospital
                </p>
              </div>
            </div>
            <img
              src="/assets/garud-logo.png"
              alt="GARUD"
              className="hidden sm:block h-10 w-10 object-contain shrink-0"
            />
          </div>

          {/* Center Editorial Statement */}
          <div
            style={{ ['--ms-delay' as any]: '110ms' }}
            className="ms-brand-in relative z-10 my-12 lg:my-0 max-w-xl"
          >
            <img
              src="/assets/blount-medsync-combined.png"
              alt="Blount Memorial Foundation Hospital — MedSync"
              className="w-full max-w-[400px] h-auto object-contain mb-6"
            />
            <div className="flex items-center gap-3.5 mb-5">
              <span className="ms-rule-draw h-px w-10 bg-[#8CD0CC]" />
              <span className="font-mono text-[10.5px] font-medium tracking-[0.18em] text-[#9EDAD6] uppercase">
                By GARUD
              </span>
            </div>
            <h1 className="font-display text-[30px] sm:text-[38px] font-bold leading-[1.1] tracking-[-0.03em] text-white">
              Smarter Resources.{' '}
              <span className="text-[#9EDAD6]">Better Hospital Operations.</span>
            </h1>
            <p className="mt-4 text-[14px] text-white/74 leading-relaxed max-w-md">
              Centralized hospital operations, department readiness, workforce scheduling, and
              capacity planning for Blount Memorial Foundation Hospital.
            </p>
          </div>

          {/* Quiet Colophon */}
          <div
            style={{ ['--ms-delay' as any]: '220ms' }}
            className="ms-brand-in relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 font-mono text-[10px] uppercase tracking-[0.1em] text-white/55"
          >
            <span>Authorized Hospital Operations</span>
            <span>Developed by GARUD</span>
          </div>
        </div>

        {/* Right: Warm Archival Paper Sign-In Surface */}
        <div className="lg:col-span-5 flex flex-col justify-between bg-[#F5F5F0] px-7 py-10 sm:px-14 lg:px-16 xl:px-20 lg:border-l lg:border-[#D9DDD6]">
          <div className="hidden lg:flex items-center justify-between border-b border-[#D9DDD6] pb-5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#5C6B77]">
            <span className="inline-flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-[#176B87]" />
              <span>Private Access</span>
            </span>
            <span>Staff Portal</span>
          </div>

          <div
            style={{ ['--ms-delay' as any]: '100ms' }}
            className="ms-brand-in mx-auto my-auto w-full max-w-[388px] py-10"
          >
            <div className="mb-9">
              <p className="lg:hidden inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#176B87] mb-3">
                <Lock className="h-3.5 w-3.5" />
                <span>Private Access</span>
              </p>
              <h2 className="font-display text-[32px] sm:text-[36px] font-bold leading-[1.08] tracking-[-0.03em] text-[#10243A]">
                Welcome Back
              </h2>
              <p className="mt-2.5 text-[13.5px] text-[#536370] leading-relaxed">
                Sign in to access your authorized hospital workspace.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="ms-panel-in mb-6 flex items-start gap-2.5 border border-[#D9B6B6] border-l-[3px] border-l-[#A93636] rounded-[8px] bg-white px-3.5 py-3 text-[12.5px] font-medium text-[#8C2B2B]"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#A93636]" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label htmlFor="email" className="block mb-2">
                  Official Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[16px] w-[16px] text-[#788794]" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@blountmemorial.org"
                    className="w-full h-[46px] pl-11 pr-3.5 text-[13.5px]"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="block mb-2">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[16px] w-[16px] text-[#788794]" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-[46px] pl-11 pr-11 text-[13.5px]"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-[2px] text-[#5C6B77] hover:bg-[#EFEFE9] hover:text-[#10243A]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center pt-0.5">
                <label className="inline-flex items-center gap-2.5 normal-case font-sans text-[12.5px] font-medium tracking-normal text-[#536370] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-3.5 w-3.5"
                  />
                  <span>Keep me signed in on this device</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="group mt-2 flex h-[48px] w-full items-center justify-between rounded-[6px] bg-[#10243A] px-5 text-[13.5px] font-semibold text-white hover:bg-[#176B87]"
              >
                <span>{submitting ? 'Verifying Session...' : 'Sign In to Workspace'}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </form>

            <p className="mt-9 border-t border-[#D9DDD6] pt-5 text-[12px] text-[#5C6B77] leading-relaxed">
              Access is restricted to authorized hospital personnel. Contact your{' '}
              <span className="font-semibold text-[#10243A]">Resource Manager</span> or hospital
              administration to request credentials.
            </p>
          </div>

          <div className="flex items-center justify-between border-t border-[#D9DDD6] pt-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#707F8C]">
            <div className="flex items-center gap-2">
              <img src="/assets/garud-logo.png" alt="GARUD" className="h-5 w-5 object-contain shrink-0" />
              <span>GARUD</span>
            </div>
            <span>© 2026 MedSync</span>
          </div>
        </div>
      </div>
    </>
  );
};
