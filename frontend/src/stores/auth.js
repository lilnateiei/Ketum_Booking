import { defineStore } from 'pinia';
import { api } from '../api';
import { connectSocket, closeSocket } from '../socket';
export const useAuth = defineStore('auth', {
  state: () => ({ user: JSON.parse(localStorage.getItem('user') || 'null'), unread: 0, chatNew: 0, toast: '' }),
  actions: {
    setSession(d) {
      localStorage.setItem('at', d.access_token); localStorage.setItem('rt', d.refresh_token); localStorage.setItem('user', JSON.stringify(d.user));
      this.user = d.user; connectSocket();
    },
    async logout() {
      try { await api.post('/auth/logout', { refresh_token: localStorage.getItem('rt') }); } catch { /* ignore */ }
      localStorage.clear(); this.user = null; this.unread = 0; this.chatNew = 0; closeSocket();
    },
    say(m) { this.toast = m; clearTimeout(this._t); this._t = setTimeout(() => { this.toast = ''; }, 3500); }
  }
});
