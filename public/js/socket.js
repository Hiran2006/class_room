// Socket.io Connection & Relay Events
const socket = io();

// Flag to check connection status
let isSocketConnected = false;

socket.on('connect', () => {
    isSocketConnected = true;
    console.log('Connected to signaling server');
    
    // Re-register if user logged in during connection/reconnection
    const user = getLoggedInUser();
    if (user) {
        socket.emit('register-user', user.id);
    }
});

socket.on('disconnect', () => {
    isSocketConnected = false;
    console.log('Disconnected from signaling server');
});

// --- Push Notification Events ---

// When a class is scheduled for current student
socket.on('class-scheduled', (classData) => {
    console.log('Notification: Class Scheduled', classData);
    
    const formattedDate = new Date(classData.scheduledTime).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    showToast(
        'New Class Scheduled!', 
        `"${classData.title}" by Teacher ${classData.teacherName} for ${formattedDate}.`, 
        'success'
    );
    
    // Refresh dashboard classes if in dashboard view
    if (typeof loadClasses === 'function') {
        loadClasses();
    }
});

// When a teacher marks a class completed
socket.on('class-completed', (classData) => {
    console.log('Notification: Class Completed', classData);
    showToast(
        'Class Completed', 
        `"${classData.title}" has been marked completed by the teacher.`, 
        'info'
    );
    
    // Refresh dashboard classes
    if (typeof loadClasses === 'function') {
        loadClasses();
    }
});

// --- WebRTC Signaling Relays ---

socket.on('peer-joined', (data) => {
    console.log('Signaling: Peer joined room:', data);
    if (typeof handlePeerJoined === 'function') {
        handlePeerJoined(data);
    }
});

socket.on('webrtc-offer', (data) => {
    console.log('Signaling: Received WebRTC offer');
    if (typeof handleOffer === 'function') {
        handleOffer(data);
    }
});

socket.on('webrtc-answer', (data) => {
    console.log('Signaling: Received WebRTC answer');
    if (typeof handleAnswer === 'function') {
        handleAnswer(data);
    }
});

socket.on('webrtc-candidate', (data) => {
    console.log('Signaling: Received ICE candidate');
    if (typeof handleCandidate === 'function') {
        handleCandidate(data);
    }
});

socket.on('peer-left', (data) => {
    console.log('Signaling: Peer left room:', data);
    if (typeof handlePeerLeft === 'function') {
        handlePeerLeft(data);
    }
});
