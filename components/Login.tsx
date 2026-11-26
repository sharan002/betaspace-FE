
import React, { useState } from 'react';
import { apiService } from '../services/api';
import { Icons } from './Icons';

interface LoginProps {
  onLogin: (user: any, token: string) => void;
}

const Login: React.FC<LoginProps> = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiService.login({ username, password });
      if (res.success) {
        if (res.user?.role === 'cert') {
          setError('Access denied');
          return;
        }
        onLogin(res.user, res.accessToken);
      } else {
        setError(res.message || 'Invalid credentials');
      }
    } catch (err) {
      setError('Connection failed. Is the server running?');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f1f4f9] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[1040px] bg-white rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.16)] overflow-hidden grid grid-cols-1 md:grid-cols-12 border border-slate-200/70 md:min-h-[640px]">
        {/* Left Brand Panel */}
        <div
          className="md:col-span-5 p-9 sm:p-12 text-white flex flex-col justify-between min-h-[360px]"
          style={{
            background: 'linear-gradient(155deg, #0b1b4d 0%, #13328f 48%, #1d57df 100%)',
          }}
        >
          <div>
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-full bg-[#09122e] border border-white/15 flex items-center justify-center shadow-sm shrink-0">
                <Icons.Settings className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-white leading-tight">BetaSpace CRM</h1>
                <p className="text-xs text-blue-200/80 leading-tight mt-0.5">Access Portal</p>
              </div>
            </div>

            <div className="mt-12 sm:mt-14">
              <h2 className="text-4xl sm:text-[42px] font-extrabold leading-[1.08] tracking-tight text-white">
                Every lead.
                <br />
                Every follow-up.
                <br />
                <span className="text-sky-300">One place.</span>
              </h2>
            </div>

            <ul className="mt-10 space-y-4 text-sm text-blue-100/90 font-medium">
              <li className="flex items-center gap-3.5">
                <span className="w-8 h-8 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4 text-sky-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                    <polyline points="16 7 22 7 22 13" />
                  </svg>
                </span>
                <span>Lead pipeline</span>
              </li>
              <li className="flex items-center gap-3.5">
                <span className="w-8 h-8 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
                  <Icons.Bell className="w-4 h-4 text-sky-200" />
                </span>
                <span>Reminders and follow-ups</span>
              </li>
              <li className="flex items-center gap-3.5">
                <span className="w-8 h-8 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4 text-sky-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M9 8h6M9 11h6M12 11l3 5" />
                  </svg>
                </span>
                <span>Lead and fee tracking</span>
              </li>
            </ul>
          </div>

          <p className="mt-12 text-xs text-blue-200/70">
            Secure sign-in for your BetaSpace CRM workspace
          </p>
        </div>

        {/* Right Sign-In Form Panel */}
        <div className="md:col-span-7 bg-[#f8fafc] p-9 sm:p-14 md:p-16 flex flex-col justify-center">
          <div className="w-full max-w-md mx-auto">
            <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Welcome back</h2>
            <p className="text-sm text-slate-500 mt-1.5">Sign in to continue to your workspace</p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm font-medium">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  placeholder="Enter your username"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  placeholder="Enter your password"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 bg-[#1d5be6] hover:bg-[#174cc4] text-white py-3.5 rounded-xl font-semibold text-sm shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Authenticating...' : 'Sign in'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
