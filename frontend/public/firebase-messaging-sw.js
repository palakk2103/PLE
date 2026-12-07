// Import Firebase scripts (compat mode required for importScripts in ServiceWorker)
importScripts('https://www.gstatic.com/firebasejs/9.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.0.0/firebase-messaging-compat.js');

// Firebase configuration (from project credentials)
const firebaseConfig = {
  apiKey: "AIzaSyC_36-RB_HPBTfo6GPDfsXaY4sL6-EJLqI",
  authDomain: "peoplesleagueofelectroni-6a877.firebaseapp.com",
  projectId: "peoplesleagueofelectroni-6a877",
  storageBucket: "peoplesleagueofelectroni-6a877.firebasestorage.app",
  messagingSenderId: "756176513268",
  appId: "1:756176513268:web:ca8bc0aad60ea8b6de16a1",
  measurementId: "G-6WH5XBJG2Q"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Get messaging instance
const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message', payload);
  
  // Note: If payload.notification exists, Firebase Web automatically displays the notification.
  // Calling showNotification manually here causes a duplicate popup. Only show for data-only payloads.
  if (!payload.notification) {
    const notificationTitle = payload.data?.title || 'PLE Notification';
    const notificationOptions = {
      body: payload.data?.body || '',
      icon: payload.data?.icon || '/favicon.png',
      data: payload.data,
      tag: payload.data?.title || 'ple-notification',
      renotify: false
    };

    self.registration.showNotification(notificationTitle, notificationOptions);
  }
});

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  const data = event.notification.data;
  const urlToOpen = data?.link || '/';
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Check if app is already open
      for (const client of clientList) {
        if (client.url.includes(urlToOpen) && 'focus' in client) {
          return client.focus();
        }
      }
      // Open new window
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
