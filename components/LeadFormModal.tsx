
import React, { useState, useLayoutEffect } from 'react';
import { Icons } from './Icons';
import { SPACE_TYPES } from './FilterPanel';
import { Lead } from '../types';
import { PIPELINE_STAGES } from '../utils/pipeline';

interface LeadFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (lead: Partial<Lead>) => void;
  initialData?: Lead | null;
  title: string;
  currentUserRole?: string;
}

const LeadFormModal: React.FC<LeadFormModalProps> = ({ isOpen, onClose, onSubmit, initialData, title, currentUserRole }) => {
  // Non-admins cannot change the plan duration once it has already been set on this lead.
  const isProgramTypeLocked = currentUserRole !== 'admin' && !!initialData?.programType;
  // Lead Status is set automatically by AI; manual edits are disabled once a lead already exists.
  const isStatusLocked = !!initialData;
  const [formData, setFormData] = useState<Partial<Lead>>(() =>
    initialData
      ? { ...initialData }
      : { userName: '', userNumber: '', course: '', location: '', leadfrom: '', profession: '', status: '', programType: '', pipeline: '' }
  );

  useLayoutEffect(() => {
    if (initialData) {
      const statusOptions = ['Hot', 'Warm', 'Cold'];
      const leadfromOptions = ['WhatsApp', 'Meta Ads','Google ads', 'Website', 'Walk-in', 'Call', 'Referral','metaads','BulkMessage'];
      const normalizeToOption = (value: string | null | undefined, options: string[]) => {
        if (!value) return value ?? '';
        return options.find(o => o.toLowerCase() === value.toLowerCase()) ?? value;
      };
      setFormData({
        ...initialData,
        status: normalizeToOption(initialData.status, statusOptions),
        leadfrom: normalizeToOption(initialData.leadfrom, leadfromOptions),
      });
    } else {
      setFormData({
        userName: '',
        userNumber: '',
        course: '',
        location: '',
        leadfrom: '',
        profession: '',
        status: '',
        programType: '',
        pipeline: ''
      });
    }
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs font-['Inter',sans-serif]">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-100 animate-in fade-in zoom-in duration-200">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-white">
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"
            title="Close"
          >
            <Icons.X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[72vh] overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Name :</label>
              <input
                type="text"
                name="userName"
                value={formData.userName || ''}
                onChange={handleChange}
                required
                className="w-full px-4 py-3 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold placeholder:text-slate-400 focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all"
                placeholder="Enter name"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Phone Number :</label>
              <input
                type="text"
                name="userNumber"
                value={formData.userNumber || ''}
                onChange={handleChange}
                required
                className="w-full px-4 py-3 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold placeholder:text-slate-400 focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all"
                placeholder="Ex: 9876543210"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Space Type :</label>
              <div className="relative">
                <select
                  name="course"
                  value={formData.course || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 pr-10 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold appearance-none focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all cursor-pointer"
                >
                  <option value="">Select Space Type</option>
                  {formData.course && !SPACE_TYPES.includes(formData.course) && (
                    <option value={formData.course}>{formData.course}</option>
                  )}
                  {SPACE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-purple-600">
                  <Icons.ChevronDown className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Plan Duration :</label>
              {isProgramTypeLocked ? (
                <div
                  title="Only admins can change the plan duration once it has been set"
                  className="w-full px-4 py-3 border rounded-2xl bg-[#f8fafc] border-slate-200/90 text-slate-700 text-sm font-bold flex items-center justify-between select-none"
                >
                  <span>{formData.programType || 'Select'}</span>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider bg-white/80 px-2 py-0.5 rounded-md border border-slate-200/60">
                    Locked
                  </span>
                </div>
              ) : (
                <div className="relative">
                  <select
                    name="programType"
                    value={formData.programType || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-3 pr-10 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold appearance-none focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all cursor-pointer"
                  >
                    <option value="">Select</option>
                    <option value="Daily">Daily</option>
                    <option value="Monthly">Monthly</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Yearly">Yearly</option>
                    {formData.programType && !['Daily', 'Monthly', 'Quarterly', 'Yearly'].includes(formData.programType) && (
                      <option value={formData.programType}>{formData.programType}</option>
                    )}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-purple-600">
                    <Icons.ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Profession :</label>
              <div className="relative">
                <select
                  name="profession"
                  value={formData.profession || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 pr-10 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold appearance-none focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all cursor-pointer"
                >
                  <option value="">Select</option>
                  <option value="Freelancer">Freelancer</option>
                  <option value="Startup Founder">Startup Founder</option>
                  <option value="Working Professional">Working Professional</option>
                  <option value="Corporate Team">Corporate Team</option>
                  <option value="Student">Student</option>
                  {formData.profession && !['Freelancer', 'Startup Founder', 'Working Professional', 'Corporate Team', 'Student'].includes(formData.profession) && (
                    <option value={formData.profession}>{formData.profession}</option>
                  )}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-purple-600">
                  <Icons.ChevronDown className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Lead Source :</label>
              <div className="relative">
                <select
                  name="leadfrom"
                  value={formData.leadfrom || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 pr-10 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold appearance-none focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all cursor-pointer"
                >
                  <option value="">Select Source</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Meta Ads">Meta Ads</option>
                  <option value="Google ads">Google ads</option>
                  <option value="Website">Website</option>
                  <option value="Walk-in">Walk-in</option>
                  <option value="Call">Call</option>
                  <option value="Referral">Referral</option>
                  <option value="metaads">metaads</option>
                  <option value="BulkMessage">BulkMessage</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-purple-600">
                  <Icons.ChevronDown className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Lead Status :</label>
              {isStatusLocked ? (
                <div
                  title="Lead Status is set automatically by AI and cannot be changed manually"
                  className="w-full px-4 py-3 border rounded-2xl bg-[#f8fafc] border-slate-200/90 text-slate-700 text-sm font-bold flex items-center justify-between select-none"
                >
                  <span>{formData.status || 'Cold'}</span>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider bg-white/80 px-2 py-0.5 rounded-md border border-slate-200/60">
                    AI Locked
                  </span>
                </div>
              ) : (
                <div className="relative">
                  <select
                    name="status"
                    value={formData.status || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-3 pr-10 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold appearance-none focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all cursor-pointer"
                  >
                    <option value="">Select Status</option>
                    <option value="Hot">Hot</option>
                    <option value="Warm">Warm</option>
                    <option value="Cold">Cold</option>
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-purple-600">
                    <Icons.ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Pipeline Stage :</label>
              <div className="relative">
                <select
                  name="pipeline"
                  value={formData.pipeline || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 pr-10 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold appearance-none focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all cursor-pointer"
                >
                  <option value="">Select Stage</option>
                  {PIPELINE_STAGES.map(stage => (
                    <option key={stage} value={stage}>{stage}</option>
                  ))}
                  {/* Keep a lead's legacy stage (e.g. "Enrolled", "Looking for job") selectable until it is migrated */}
                  {formData.pipeline && !(PIPELINE_STAGES as readonly string[]).includes(formData.pipeline) && (
                    <option value={formData.pipeline}>{formData.pipeline} (legacy)</option>
                  )}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-purple-600">
                  <Icons.ChevronDown className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Location :</label>
              <input
                type="text"
                name="location"
                value={formData.location || ''}
                onChange={handleChange}
                className="w-full px-4 py-3 bg-white border border-slate-200/90 rounded-2xl text-slate-900 text-sm font-bold placeholder:text-slate-400 focus:outline-none focus:border-[#51228d] focus:ring-2 focus:ring-[#51228d]/20 transition-all"
                placeholder="City / Region"
              />
            </div>
          </div>
        </form>

        <div className="p-5 sm:p-6 border-t border-slate-100 bg-white">
          <div className="grid grid-cols-2 gap-3 w-full">
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3.5 font-bold text-sm rounded-2xl transition-all active:scale-95 text-center bg-purple-100/70 hover:bg-purple-100 text-purple-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              onClick={handleSubmit}
              style={{ color: '#ffffff' }}
              className="w-full py-3.5 text-white !text-white font-bold text-sm rounded-2xl shadow-md transition-all active:scale-95 text-center flex items-center justify-center gap-2 bg-[#51228d] hover:bg-[#431a77] shadow-purple-900/20"
            >
              {initialData ? 'Save Changes' : 'Add Lead'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LeadFormModal;
