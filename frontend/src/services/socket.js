import { io } from 'socket.io-client';

const LOCAL_SOCKET_URL = 'http://localhost:3000';
const PRODUCTION_SOCKET_URL = 'https://tomato-live-backend-nsou.onrender.com';
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.PROD ? PRODUCTION_SOCKET_URL : LOCAL_SOCKET_URL);

export const createSocket = (token) =>
  io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
  });
