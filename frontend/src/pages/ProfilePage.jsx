import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { userApi } from '../api/user.api';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import Spinner from '../components/ui/Spinner';
import { useToast } from '../components/ui/Toast';
import { useAuthStore } from '../store/auth.store';

function formatMemberSince(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getInitials(firstName, lastName) {
  const first = firstName?.trim()?.charAt(0) || '';
  const last = lastName?.trim()?.charAt(0) || '';
  return (first + last).toUpperCase() || 'U';
}

export default function ProfilePage() {
  const { user, setUser, logout } = useAuthStore();
  const navigate = useNavigate();
  const showToast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [error, setError] = useState('');

  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await userApi.getProfile();
        const profile = res.data?.user || res.data || res;
        if (!active) return;
        setUser(profile);
        setFirstName(profile?.firstName || '');
        setLastName(profile?.lastName || '');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load profile');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadProfile();
    return () => {
      active = false;
    };
  }, [setUser]);

  const trimmedFirstName = firstName.trim();
  const trimmedLastName = lastName.trim();
  const hasChanges =
    trimmedFirstName !== (user?.firstName || '') ||
    trimmedLastName !== (user?.lastName || '');

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setError('');

    if (!trimmedFirstName || !trimmedLastName) {
      setError('First name and last name are required.');
      return;
    }

    const payload = {};
    if (trimmedFirstName !== user?.firstName) payload.firstName = trimmedFirstName;
    if (trimmedLastName !== user?.lastName) payload.lastName = trimmedLastName;

    if (Object.keys(payload).length === 0) {
      return;
    }

    setSaving(true);
    try {
      const res = await userApi.updateProfile(payload);
      const updatedUser = res.data?.user || res.data || res;
      setUser(updatedUser);
      setFirstName(updatedUser?.firstName || trimmedFirstName);
      setLastName(updatedUser?.lastName || trimmedLastName);
      showToast('Profile updated successfully!', 'success');
    } catch (err) {
      setError(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProfile = async () => {
    setDeleting(true);
    try {
      await userApi.deleteProfile();
      setDeleteModalOpen(false);
      logout();
      showToast('Account deleted successfully', 'success');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to delete profile');
      setDeleteModalOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">My Profile</h1>
        <p className="text-sm text-gray-500 mt-1">
          View and update your account details or manage your account.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Account Overview */}
      <div className="card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-full bg-primary-900 text-white flex items-center justify-center text-lg font-bold shrink-0">
            {getInitials(user?.firstName, user?.lastName)}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold text-gray-900">
                {user?.firstName} {user?.lastName}
              </h2>
              {user?.emailVerified && (
                <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                  Verified
                </span>
              )}
            </div>
            <p className="text-sm text-gray-600">{user?.email}</p>
          </div>
        </div>
        <div className="text-sm text-gray-500 sm:text-right">
          <p className="text-xs uppercase tracking-wide text-gray-400">Member Since</p>
          <p className="font-medium text-gray-700">{formatMemberSince(user?.createdAt)}</p>
        </div>
      </div>

      {/* Edit Profile Form */}
      <div className="card">
        <h3 className="text-base font-semibold text-gray-900 mb-4">Personal Details</h3>
        <form onSubmit={handleUpdateProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="First Name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
            <Input
              label="Last Name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>

          <Input
            label="Email Address"
            type="email"
            value={user?.email || ''}
            disabled
          />

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={!hasChanges || saving}
              onClick={() => {
                setFirstName(user?.firstName || '');
                setLastName(user?.lastName || '');
                setError('');
              }}
            >
              Reset
            </Button>
            <Button
              type="submit"
              loading={saving}
              disabled={!hasChanges}
            >
              Save Changes
            </Button>
          </div>
        </form>
      </div>

      {/* Danger Zone */}
      <div className="card border-red-200 bg-red-50/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-red-700">Delete Account</h3>
            <p className="text-sm text-gray-600 mt-1">
              Permanently remove your profile and sign out of this device. This action cannot be undone.
            </p>
          </div>
          <Button
            type="button"
            variant="danger"
            className="shrink-0"
            onClick={() => setDeleteModalOpen(true)}
          >
            Delete Account
          </Button>
        </div>
      </div>

      <Modal
        open={deleteModalOpen}
        onClose={() => !deleting && setDeleteModalOpen(false)}
        title="Delete your account?"
        confirmText="Delete Account"
        onConfirm={handleDeleteProfile}
        loading={deleting}
        danger
      >
        Are you sure you want to permanently delete your profile ({user?.email})? You will be signed out immediately and your account data cannot be recovered.
      </Modal>
    </div>
  );
}

