import React, { useEffect, useState } from 'react';
import { Icons } from './Icons';

interface DailyReminderGateProps {
  isAuthenticated: boolean;
}

const DAILY_REMINDER_STORAGE_KEY = 'minmini_message_reminder_ack_date';
const USER_STORAGE_KEY = 'crm_user'; // adjust if different
const FIRST_LOGIN_DATE_STORAGE_KEY_PREFIX = 'crm_first_login_date_';

const getLocalDateKey = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};


const getDeviceType = () => {
  const userAgent = navigator.userAgent.toLowerCase();

  const isMobileUA = /mobile|android|iphone|ipad|ipod/.test(userAgent);
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const smallScreen = window.innerWidth <= 768;

  if (isMobileUA || (isTouchDevice && smallScreen)) {
    return "Mobile";
  }

  return "Laptop/Desktop";
};
const isReminderTimeWindow = (date: Date = new Date()): boolean => {
  const hour = date.getHours();
  // return hour >= 2 && hour < 23;
  return hour >= 0 && hour < 24;
};

const DailyReminderGate: React.FC<DailyReminderGateProps> = ({ isAuthenticated }) => {
  const [isAcknowledged, setIsAcknowledged] = useState(true);
  const [username, setUsername] = useState<string>('');

  // Retrieve username from local storage
  useEffect(() => {
    try {
      const userData = localStorage.getItem(USER_STORAGE_KEY);
      if (userData) {
        const parsed = JSON.parse(userData);
        // Depending on the exact structure, you might need parsed.username or parsed.user?.username
        setUsername(parsed.username || 'User');
      }
    } catch (error) {
      console.error('Failed to parse user data from localStorage', error);
      setUsername('User');
    }
  }, []);

  const getOrCreateFirstLoginDate = (user: string): string => {
    const storageKey = `${FIRST_LOGIN_DATE_STORAGE_KEY_PREFIX}${user}`;
    const existingFirstLoginDate = localStorage.getItem(storageKey);
    if (existingFirstLoginDate) return existingFirstLoginDate;

    const newFirstLoginDate = new Date().toISOString();
    localStorage.setItem(storageKey, newFirstLoginDate);
    return newFirstLoginDate;
  };

  const handleAcknowledge = async () => {
    localStorage.setItem(DAILY_REMINDER_STORAGE_KEY, getLocalDateKey());
    setIsAcknowledged(true);

    if (!isAuthenticated || !username) return;

    const loginData = {
      username,
      loginTime: new Date().toISOString(),
      firstLoginDate: getOrCreateFirstLoginDate(username),
      device: getDeviceType()
    };

    try {
      const res = await fetch('https://betaspace.botkovai.in/betaapi/login-log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(loginData),
      });

      const data = await res.json();
      console.log('Login log sent successfully:', data);
    } catch (err) {
      console.error('Failed to send login log:', err);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) {
      setIsAcknowledged(true);
      return;
    }

    // const evaluateReminderGate = () => {
    //   if (!isReminderTimeWindow()) {
    //     setIsAcknowledged(true);
    //     return;
    //   }

    //   const today = getLocalDateKey();
    //   const acknowledgedDate = localStorage.getItem(DAILY_REMINDER_STORAGE_KEY);
    //   setIsAcknowledged(acknowledgedDate === today);
    // };

    const evaluateReminderGate = () => {
  if (!isReminderTimeWindow()) {
    setIsAcknowledged(true);
    return;
  }

  const today = getLocalDateKey();
  const acknowledgedDate = localStorage.getItem(DAILY_REMINDER_STORAGE_KEY);

  // If no acknowledgement stored → show popup
  if (!acknowledgedDate) {
    setIsAcknowledged(false);
    return;
  }

  // If stored date is today → already acknowledged
  if (acknowledgedDate === today) {
    setIsAcknowledged(true);
  } else {
    // If stored date is old → reset and show again
    localStorage.removeItem(DAILY_REMINDER_STORAGE_KEY);
    setIsAcknowledged(false);
  }
};

    evaluateReminderGate();
    const intervalId = window.setInterval(evaluateReminderGate, 60 * 1000);
    const handleVisibilityChange = () => evaluateReminderGate();

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated]);

  if (!isAuthenticated || isAcknowledged) return null;

  return (
    <div className="fixed inset-0 z-[20000] bg-[#f1f5f9]/90 dark:bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_24px_64px_-15px_rgba(15,23,42,0.12)] overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#1d4ed8] via-[#2563eb] to-[#0ea5e9]" />
        <div className="p-6 sm:p-7 space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center shrink-0">
              <Icons.Bell className="w-5 h-5 text-[#2563eb] dark:text-blue-400" />
            </div>
            <div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-50 dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-300 mb-1">
                Daily Check-in
              </span>
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                Daily Reminder
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Good Morning <span className="font-semibold text-slate-700 dark:text-slate-200">{username}</span>, please confirm before opening your dashboard.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#ecfdf5] dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
              <Icons.WhatsApp className="w-4 h-4 text-[#25D366]" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug">
              Whether you have sent a message to BetaSpace Assistant?
            </p>
          </div>

          <button
            onClick={handleAcknowledge}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] active:bg-[#1e40af] text-white py-2.5 px-4 rounded-xl font-bold text-sm shadow-sm hover:shadow transition-all cursor-pointer"
          >
            <Icons.CheckCircle className="w-4 h-4" />
            <span>Yes, Continue to Dashboard</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DailyReminderGate;
