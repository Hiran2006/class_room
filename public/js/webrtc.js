// Jitsi Meet Classroom Integration
let jitsiApi = null;
let currentClassId = null;

/**
 * Initializes and embeds Jitsi Meet Iframe inside the Classroom container.
 */
function startClassroom(classId, user, classTitle, teacherName, studentName) {
    currentClassId = classId;

    // Set UI metadata in the headers
    document.getElementById('room-class-title').textContent = classTitle;
    document.getElementById('room-teacher-name').innerHTML = `<i class="fa-solid fa-chalkboard-teacher"></i> Teacher: ${teacherName}`;
    document.getElementById('room-student-name').innerHTML = `<i class="fa-solid fa-user-graduate"></i> Student: ${studentName}`;

    // Clear any previous Jitsi instance
    const container = document.getElementById('jitsi-meet-container');
    container.innerHTML = '';
    
    if (jitsiApi) {
        jitsiApi.dispose();
        jitsiApi = null;
    }

    // Jitsi Configurations
    const domain = 'meet.jit.si';
    
    // Create a unique, URL-safe room name based on class ID
    const roomUniqueName = `AuraLearn-Class-${classId}`;
    
    const options = {
        roomName: roomUniqueName,
        width: '100%',
        height: '100%',
        parentNode: container,
        userInfo: {
            displayName: user.username
        },
        configOverwrite: {
            startWithAudioMuted: false,
            startWithVideoMuted: false,
            prejoinPageEnabled: false,          // Skips Jitsi prejoin screen for direct entry
            disableThirdPartyRequests: true,
            enableWelcomePage: false
        },
        interfaceConfigOverwrite: {
            SHOW_JITSI_WATERMARK: false,
            SHOW_WATERMARK_FOR_GUESTS: false,
            TOOLBAR_BUTTONS: [
                'microphone', 'camera', 'desktop', 'fullscreen',
                'fodeviceselection', 'hangup', 'chat', 'settings', 
                'videoquality', 'tileview', 'videobackgroundblur'
            ]
        }
    };

    console.log(`Launching Jitsi Meet in room: ${roomUniqueName}`);
    jitsiApi = new JitsiMeetExternalAPI(domain, options);

    // Listen for the Jitsi native Hang Up / Leave conference event
    jitsiApi.addEventListener('videoConferenceLeft', () => {
        console.log('User left the Jitsi video call');
        exitClassroomDirect();
    });

    // Notify other users via sockets that we entered the classroom (for dashboard status checking)
    socket.emit('join-room', {
        classId: currentClassId,
        userId: user.id,
        username: user.username,
        role: user.role
    });
}

/**
 * Triggered when user clicks our custom 'Exit Classroom' button or Jitsi hangup event completes.
 */
function leaveClassroom() {
    if (jitsiApi) {
        jitsiApi.dispose();
        jitsiApi = null;
    }

    const user = getLoggedInUser();
    if (user && currentClassId) {
        socket.emit('leave-room', {
            classId: currentClassId,
            userId: user.id,
            username: user.username
        });
    }

    const container = document.getElementById('jitsi-meet-container');
    if (container) container.innerHTML = '';
    currentClassId = null;
}

/**
 * Internal callback to force UI redirection back to dashboard when Jitsi hangs up natively.
 */
function exitClassroomDirect() {
    leaveClassroom();
    if (typeof showView === 'function') {
        showView('dashboard');
        loadClasses();
    }
    if (typeof showToast === 'function') {
        showToast('Left Classroom', 'You exited the virtual class session.', 'info');
    }
}

// --- Stub Handlers for compatibility with socket.js ---
// Since we are delegating connections to Jitsi, these signaling relays are no longer needed
// but we stub them to prevent console ReferenceErrors.
function handlePeerJoined(data) {}
function handleOffer(data) {}
function handleAnswer(data) {}
function handleCandidate(data) {}
function handlePeerLeft(data) {}
