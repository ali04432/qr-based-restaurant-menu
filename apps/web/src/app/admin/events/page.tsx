'use client';

import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Plus,
  Edit2,
  Trash2,
  ToggleLeft,
  ToggleRight,
  RefreshCw,
  X,
  Search,
  CheckCircle2,
  AlertCircle,
  Activity
} from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { adminService } from '../../../services/admin.service';
import { useAuthContext } from '../../../context/AuthContext';
import { Event, CreateEventInput, UserRole } from '@qr-menu/shared';

export default function AdminEventsPage() {
  const { user, token } = useAuthContext();
  const restaurantId = user?.restaurantId || '1';

  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Event | null>(null);
  
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formEventType, setFormEventType] = useState('PROMOTION');
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Delete confirm
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchData = async () => {
    if (!token) return;
    try {
      setRefreshing(true);
      const data = await adminService.getEvents(restaurantId, token);
      setEvents(data || []);
    } catch (err) {
      console.warn('[AdminEvents] Failed to fetch events', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [restaurantId, token]);

  const openCreateModal = () => {
    setEditing(null);
    setFormName('');
    setFormDescription('');
    setFormEventType('PROMOTION');
    
    // Default dates
    const now = new Date();
    setFormStartDate(now.toISOString().slice(0, 16));
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    setFormEndDate(nextWeek.toISOString().slice(0, 16));
    
    setFormIsActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (event: Event) => {
    setEditing(event);
    setFormName(event.name);
    setFormDescription(event.description || '');
    setFormEventType(event.eventType);
    
    // Format dates for datetime-local input
    setFormStartDate(new Date(event.startDate).toISOString().slice(0, 16));
    setFormEndDate(new Date(event.endDate).toISOString().slice(0, 16));
    
    setFormIsActive(event.isActive);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setFormError('');

    if (!formName.trim() || !formEventType.trim()) {
      setFormError('Name and event type are required.');
      return;
    }
    
    if (new Date(formEndDate) <= new Date(formStartDate)) {
      setFormError('End date must be after start date.');
      return;
    }

    setIsSubmitting(true);
    try {
      const input: CreateEventInput = {
        restaurantId,
        name: formName.trim(),
        description: formDescription.trim() || undefined,
        eventType: formEventType,
        startDate: new Date(formStartDate).toISOString(),
        endDate: new Date(formEndDate).toISOString(),
        isActive: formIsActive,
      };

      if (editing) {
        await adminService.updateEvent(editing.id, input, token);
      } else {
        await adminService.createEvent(input, token);
      }
      setModalOpen(false);
      fetchData();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save event.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (event: Event) => {
    if (!token) return;
    try {
      await adminService.updateEvent(event.id, { isActive: !event.isActive }, token);
      fetchData();
    } catch (err) {
      console.warn('[AdminEvents] Failed to toggle event', err);
    }
  };

  const handleDelete = async () => {
    if (!token || !deleteId) return;
    setIsDeleting(true);
    try {
      await adminService.deleteEvent(deleteId, token);
      setDeleteId(null);
      fetchData();
    } catch (err) {
      console.warn('[AdminEvents] Failed to delete event', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredEvents = events.filter((e) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.name.toLowerCase().includes(q) ||
      e.eventType.toLowerCase().includes(q) ||
      (e.description && e.description.toLowerCase().includes(q))
    );
  });

  const activeCount = events.filter((e) => e.isActive && new Date(e.endDate) > new Date()).length;
  const upcomingCount = events.filter((e) => e.isActive && new Date(e.startDate) > new Date()).length;
  const pastCount = events.filter((e) => new Date(e.endDate) < new Date()).length;

  return (
    <AdminLayout
      title="Event Management"
      subtitle="Manage Promotions, Themed Nights, and Special Events"
      requiredRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.MANAGER]}
      onRefresh={fetchData}
      isRefreshing={refreshing}
    >
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <RefreshCw className="w-6 h-6 animate-spin text-[#E6A52E]" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* ── Summary Cards ── */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl p-5 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <Activity className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <p className="text-xs text-[#A1A1AA] font-medium">Active Now</p>
                  <p className="text-2xl font-bold text-[#F5F5F5]">{activeCount}</p>
                </div>
              </div>
            </div>
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl p-5 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E6A52E]/15 border border-[#E6A52E]/30 flex items-center justify-center">
                  <Calendar className="w-5 h-5 text-[#E6A52E]" />
                </div>
                <div>
                  <p className="text-xs text-[#A1A1AA] font-medium">Upcoming</p>
                  <p className="text-2xl font-bold text-[#F5F5F5]">{upcomingCount}</p>
                </div>
              </div>
            </div>
            <div className="bg-[#151719] border border-[#292B2F] rounded-2xl p-5 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1B1D20] border border-[#292B2F] flex items-center justify-center">
                  <AlertCircle className="w-5 h-5 text-[#A1A1AA]" />
                </div>
                <div>
                  <p className="text-xs text-[#A1A1AA] font-medium">Past Events</p>
                  <p className="text-2xl font-bold text-[#F5F5F5]">{pastCount}</p>
                </div>
              </div>
            </div>
          </div>

          {/* ── Toolbar ── */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A1A1AA]" />
              <input
                type="text"
                placeholder="Search events..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-[#292B2F] rounded-xl text-xs bg-[#151719] text-[#F5F5F5] placeholder-[#A1A1AA]/60 focus:border-[#E6A52E] outline-none"
              />
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2 bg-[#E6A52E] text-[#08090B] text-xs font-bold rounded-xl hover:bg-[#F3BA49] transition shadow-md"
            >
              <Plus className="w-4 h-4" />
              Create Event
            </button>
          </div>

          {/* ── Events Table ── */}
          <div className="bg-[#151719] border border-[#292B2F] rounded-2xl overflow-hidden shadow-xl">
            {filteredEvents.length === 0 ? (
              <div className="text-center py-12 text-[#A1A1AA]">
                <Calendar className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No events found.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-[#F5F5F5]">
                  <thead>
                    <tr className="bg-[#0D0F12] border-b border-[#292B2F]">
                      <th className="text-left px-4 py-3 font-semibold text-[#A1A1AA]">Event Name</th>
                      <th className="text-left px-4 py-3 font-semibold text-[#A1A1AA]">Type</th>
                      <th className="text-left px-4 py-3 font-semibold text-[#A1A1AA]">Timeline</th>
                      <th className="text-left px-4 py-3 font-semibold text-[#A1A1AA]">Status</th>
                      <th className="text-right px-4 py-3 font-semibold text-[#A1A1AA]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#292B2F]/60">
                    {filteredEvents.map((event) => {
                      const now = new Date();
                      const start = new Date(event.startDate);
                      const end = new Date(event.endDate);
                      let statusBadge = null;

                      if (!event.isActive) {
                        statusBadge = <span className="text-[#A1A1AA] bg-[#1B1D20] border border-[#292B2F] px-2 py-0.5 rounded-full">Inactive</span>;
                      } else if (end < now) {
                        statusBadge = <span className="text-[#A1A1AA] bg-[#1B1D20] border border-[#292B2F] px-2 py-0.5 rounded-full">Ended</span>;
                      } else if (start > now) {
                        statusBadge = <span className="text-[#E6A52E] bg-[#E6A52E]/15 border border-[#E6A52E]/30 px-2 py-0.5 rounded-full">Upcoming</span>;
                      } else {
                        statusBadge = <span className="text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Live</span>;
                      }

                      return (
                        <tr key={event.id} className="hover:bg-[#1B1D20] transition-colors">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F5F5F5]">{event.name}</p>
                            {event.description && <p className="text-[#A1A1AA] text-[10px] mt-0.5 line-clamp-1">{event.description}</p>}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-medium text-[#E6A52E] bg-[#1B1D20] px-2 py-1 rounded-lg border border-[#292B2F]">
                              {event.eventType}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#A1A1AA]">
                            <div className="flex flex-col gap-1">
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-[#E6A52E]" />
                                {start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                              <span className="text-[#A1A1AA]/70 pl-4">to {end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {statusBadge}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleActive(event)}
                                title={event.isActive ? 'Deactivate' : 'Activate'}
                                className="p-1.5 text-[#A1A1AA] hover:text-[#F5F5F5] rounded-lg transition"
                              >
                                {event.isActive ? <ToggleRight className="w-4 h-4 text-emerald-400" /> : <ToggleLeft className="w-4 h-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(event)}
                                className="p-1.5 text-[#A1A1AA] hover:text-[#E6A52E] hover:bg-[#1B1D20] rounded-lg transition"
                                title="Edit"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteId(event.id)}
                                className="p-1.5 text-[#A1A1AA] hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Create/Edit Modal ── */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-[#151719] border border-[#292B2F] rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#292B2F]">
              <h3 className="text-sm font-bold text-[#F5F5F5]">
                {editing ? 'Edit Event' : 'Create Event'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#A1A1AA] hover:text-[#F5F5F5]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Event Name *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Happy Hour, Jazz Night"
                  className="w-full px-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] focus:border-[#E6A52E] outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Description</label>
                <textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Provide some details..."
                  rows={2}
                  className="w-full px-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] focus:border-[#E6A52E] outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Event Type *</label>
                <select
                  value={formEventType}
                  onChange={(e) => setFormEventType(e.target.value)}
                  className="w-full px-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] focus:border-[#E6A52E] outline-none"
                >
                  <option value="PROMOTION">Promotion</option>
                  <option value="THEMED_NIGHT">Themed Night</option>
                  <option value="LIVE_MUSIC">Live Music</option>
                  <option value="SPECIAL_MENU">Special Menu</option>
                  <option value="HOLIDAY">Holiday</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">Start Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] focus:border-[#E6A52E] outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#A1A1AA] mb-1">End Date & Time *</label>
                  <input
                    type="datetime-local"
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#1B1D20] border border-[#292B2F] rounded-xl text-xs text-[#F5F5F5] focus:border-[#E6A52E] outline-none"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="text-xs font-semibold text-[#A1A1AA]">Active</label>
                <button
                  type="button"
                  onClick={() => setFormIsActive(!formIsActive)}
                  className={`w-10 h-5 rounded-full transition-colors ${
                    formIsActive ? 'bg-emerald-500' : 'bg-[#292B2F]'
                  } relative`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
                      formIsActive ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#292B2F]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-[#F5F5F5] border border-[#292B2F] rounded-xl hover:bg-[#1B1D20] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-[#E6A52E] text-[#08090B] text-xs font-bold rounded-xl hover:bg-[#F3BA49] disabled:opacity-50 transition"
                >
                  {isSubmitting ? 'Saving...' : editing ? 'Update Event' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation ── */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-[#151719] border border-[#292B2F] rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-sm font-bold text-[#F5F5F5] mb-2">Delete Event</h3>
            <p className="text-xs text-[#A1A1AA] mb-4">
              Are you sure you want to delete this event? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteId(null)}
                className="px-4 py-2 text-xs font-semibold text-[#A1A1AA] hover:text-[#F5F5F5] border border-[#292B2F] rounded-xl hover:bg-[#1B1D20] transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-xl hover:bg-rose-500 disabled:opacity-50 transition"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
