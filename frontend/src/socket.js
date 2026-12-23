import { io } from 'socket.io-client';
let s = null;
export const getSocket = () => s;
export function connectSocket() { if (!s && localStorage.getItem('at')) s = io({ auth: cb => cb({ token: localStorage.getItem('at') }) }); return s; }
export function closeSocket() { s?.disconnect(); s = null; }
