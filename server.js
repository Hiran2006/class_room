const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'super-secret-key-for-tuition-app';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Active sockets map: userId -> socket.id
const activeUsers = {};

// Helper middleware for JWT authentication
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) return res.status(401).json({ error: 'Access token required' });

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: 'Invalid or expired token' });
        req.user = user;
        next();
    });
}

// --- AUTH API ---

// Register
app.post('/api/auth/register', (req, res) => {
    const { username, password, role } = req.body;

    if (!username || !password || !role) {
        return res.status(400).json({ error: 'Username, password, and role are required' });
    }

    if (role !== 'teacher' && role !== 'student') {
        return res.status(400).json({ error: 'Role must be either teacher or student' });
    }

    const users = db.getUsers();
    if (users.find(u => u.username.toLowerCase() === username.toLowerCase())) {
        return res.status(400).json({ error: 'Username already exists' });
    }

    const newUser = {
        id: 'usr_' + Math.random().toString(36).substr(2, 9),
        username,
        password,
        role
    };

    users.push(newUser);
    db.saveUsers(users);

    const token = jwt.sign({ id: newUser.id, username: newUser.username, role: newUser.role }, JWT_SECRET, { expiresIn: '24h' });
    res.status(201).json({
        message: 'User registered successfully',
        token,
        user: { id: newUser.id, username: newUser.username, role: newUser.role }
    });
});

// Login
app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
    }

    const users = db.getUsers();
    const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());

    let isPasswordValid = false;
    if (user) {
        if (user.password && user.password === password) {
            isPasswordValid = true;
        } else if (user.passwordHash) {
            if (user.passwordHash === password) {
                isPasswordValid = true;
            } else {
                try {
                    isPasswordValid = bcrypt.compareSync(password, user.passwordHash);
                } catch (e) {
                    isPasswordValid = false;
                }
            }
        }
    }

    if (!user || !isPasswordValid) {
        return res.status(401).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
    res.json({
        message: 'Login successful',
        token,
        user: { id: user.id, username: user.username, role: user.role }
    });
});

// --- CLASS API ---

// Get all students (for selection by teacher)
app.get('/api/students', authenticateToken, (req, res) => {
    if (req.user.role !== 'teacher') {
        return res.status(403).json({ error: 'Only teachers can fetch the students list' });
    }
    const users = db.getUsers();
    const students = users
        .filter(u => u.role === 'student')
        .map(u => ({ id: u.id, username: u.username }));
    res.json(students);
});

// Schedule a class
app.post('/api/classes', authenticateToken, (req, res) => {
    if (req.user.role !== 'teacher') {
        return res.status(403).json({ error: 'Only teachers can schedule classes' });
    }

    const { title, studentId, scheduledTime } = req.body;
    if (!title || !studentId || !scheduledTime) {
        return res.status(400).json({ error: 'Title, student ID, and scheduled time are required' });
    }

    // Verify student exists
    const users = db.getUsers();
    const student = users.find(u => u.id === studentId && u.role === 'student');
    if (!student) {
        return res.status(400).json({ error: 'Invalid student ID' });
    }

    const classes = db.getClasses();
    const newClass = {
        id: 'cls_' + Math.random().toString(36).substr(2, 9),
        title,
        teacherId: req.user.id,
        teacherName: req.user.username,
        studentId,
        studentName: student.username,
        scheduledTime,
        status: 'scheduled'
    };

    classes.push(newClass);
    db.saveClasses(classes);

    // Send real-time notification if student is online
    const studentSocketId = activeUsers[studentId];
    if (studentSocketId) {
        io.to(studentSocketId).emit('class-scheduled', {
            id: newClass.id,
            title: newClass.title,
            teacherName: newClass.teacherName,
            scheduledTime: newClass.scheduledTime
        });
    }

    res.status(201).json({
        message: 'Class scheduled successfully',
        class: newClass
    });
});

// Get scheduled classes
app.get('/api/classes', authenticateToken, (req, res) => {
    const classes = db.getClasses();
    let userClasses = [];

    if (req.user.role === 'teacher') {
        userClasses = classes.filter(c => c.teacherId === req.user.id);
    } else {
        userClasses = classes.filter(c => c.studentId === req.user.id);
    }

    // Sort classes chronologically (upcoming first)
    userClasses.sort((a, b) => new Date(a.scheduledTime) - new Date(b.scheduledTime));

    res.json(userClasses);
});

// Mark class status
app.patch('/api/classes/:id/status', authenticateToken, (req, res) => {
    if (req.user.role !== 'teacher') {
        return res.status(403).json({ error: 'Only teachers can mark class status' });
    }

    const { status } = req.body;
    if (status !== 'completed' && status !== 'scheduled') {
        return res.status(400).json({ error: 'Invalid status. Must be completed or scheduled' });
    }

    const classes = db.getClasses();
    const classIdx = classes.findIndex(c => c.id === req.params.id && c.teacherId === req.user.id);

    if (classIdx === -1) {
        return res.status(404).json({ error: 'Class not found or unauthorized' });
    }

    classes[classIdx].status = status;
    db.saveClasses(classes);

    // Notify student of completion if online
    const studentSocketId = activeUsers[classes[classIdx].studentId];
    if (studentSocketId) {
        io.to(studentSocketId).emit('class-completed', {
            id: classes[classIdx].id,
            title: classes[classIdx].title,
            status: status
        });
    }

    res.json({
        message: `Class status updated to ${status}`,
        class: classes[classIdx]
    });
});

// Fallback to index.html for client-side routing
app.get('*all', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// --- SOCKET.IO SIGNALING & EVENTS ---

io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // Register active user session
    socket.on('register-user', (userId) => {
        activeUsers[userId] = socket.id;
        console.log(`User ${userId} registered to socket ${socket.id}`);
    });

    // Leave application/unregister
    socket.on('unregister-user', (userId) => {
        if (activeUsers[userId] === socket.id) {
            delete activeUsers[userId];
            console.log(`User ${userId} unregistered`);
        }
    });

    // Join a class room for WebRTC signaling
    socket.on('join-room', ({ classId, userId, username, role }) => {
        socket.join(classId);
        console.log(`${role} ${username} (${userId}) joined room: ${classId}`);

        // Notify other participants in the room
        socket.to(classId).emit('peer-joined', { userId, username, role, socketId: socket.id });
    });

    // Relay WebRTC connection details (Offer, Answer, ICE Candidates)
    socket.on('webrtc-offer', ({ classId, offer }) => {
        socket.to(classId).emit('webrtc-offer', { offer, senderSocketId: socket.id });
    });

    socket.on('webrtc-answer', ({ classId, answer }) => {
        socket.to(classId).emit('webrtc-answer', { answer, senderSocketId: socket.id });
    });

    socket.on('webrtc-candidate', ({ classId, candidate }) => {
        socket.to(classId).emit('webrtc-candidate', { candidate, senderSocketId: socket.id });
    });

    // Leave a classroom session
    socket.on('leave-room', ({ classId, userId, username }) => {
        socket.leave(classId);
        console.log(`User ${username} (${userId}) left room: ${classId}`);
        socket.to(classId).emit('peer-left', { userId, username });
    });

    socket.on('disconnect', () => {
        console.log(`Socket disconnected: ${socket.id}`);
        // Clean up activeUsers map
        for (const [userId, socketId] of Object.entries(activeUsers)) {
            if (socketId === socket.id) {
                delete activeUsers[userId];
                console.log(`User ${userId} unregistered on disconnect`);
                break;
            }
        }
    });
});

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
