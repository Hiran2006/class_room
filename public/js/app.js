// Main SPA Router, Auth, API, and Dashboard Controllers

let currentView = 'auth';
let activeRoleSelection = 'student'; // default selection in auth registration

document.addEventListener('DOMContentLoaded', () => {
    // Check if user is already logged in
    const token = localStorage.getItem('auth_token');
    const user = getLoggedInUser();

    if (token && user) {
        // Automatically connect socket and show dashboard
        socket.emit('register-user', user.id);
        showView('dashboard');
        initDashboard();
    } else {
        showView('auth');
    }
});

// --- HELPER STORAGE FUNCTIONS ---

function getLoggedInUser() {
    const userStr = localStorage.getItem('auth_user');
    try {
        return userStr ? JSON.parse(userStr) : null;
    } catch (e) {
        return null;
    }
}

function getAuthHeaders() {
    const token = localStorage.getItem('auth_token');
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
    };
}

// --- NAVIGATION & ROUTER ---

function showView(viewId) {
    document.querySelectorAll('.view-section').forEach(section => {
        section.classList.add('hidden');
        section.classList.remove('active');
    });

    const targetSection = document.getElementById(`${viewId}-view`);
    if (targetSection) {
        targetSection.classList.remove('hidden');
        targetSection.classList.add('active');
        currentView = viewId;
    }
}

// --- AUTHENTICATION ---

function switchAuthTab(type) {
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const roleGroup = document.getElementById('role-group');
    const submitBtn = document.getElementById('auth-submit-btn');

    document.getElementById('auth-error').classList.add('hidden');

    if (type === 'login') {
        tabLogin.classList.add('active');
        tabRegister.classList.remove('active');
        roleGroup.classList.add('hidden');
        submitBtn.querySelector('span').textContent = 'Sign In';
    } else {
        tabRegister.classList.add('active');
        tabLogin.classList.remove('active');
        roleGroup.classList.remove('hidden');
        submitBtn.querySelector('span').textContent = 'Create Account';
        updateRoleUI();
    }
}

function updateRoleUI() {
    const roleRadios = document.getElementsByName('auth-role');
    let selectedVal = 'student';

    for (const radio of roleRadios) {
        const optionLabel = radio.closest('.role-option');
        if (radio.checked) {
            optionLabel.classList.add('active');
            selectedVal = radio.value;
        } else {
            optionLabel.classList.remove('active');
        }
    }
    activeRoleSelection = selectedVal;
}

async function handleAuthSubmit(event) {
    event.preventDefault();
    
    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value;
    const isRegister = document.getElementById('tab-register').classList.contains('active');
    const errorAlert = document.getElementById('auth-error');
    const errorMsg = document.getElementById('auth-error-msg');
    
    errorAlert.classList.add('hidden');

    const url = isRegister ? '/api/auth/register' : '/api/auth/login';
    const body = isRegister 
        ? { username, password, role: activeRoleSelection }
        : { username, password };

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Authentication failed');
        }

        // Save credentials
        localStorage.setItem('auth_token', data.token);
        localStorage.setItem('auth_user', JSON.stringify(data.user));

        // Connect socket session
        socket.emit('register-user', data.user.id);

        showToast(
            'Success', 
            isRegister ? 'Account created successfully!' : 'Logged in successfully!', 
            'success'
        );

        // Transition to Dashboard
        showView('dashboard');
        initDashboard();

        // Clear forms
        document.getElementById('auth-username').value = '';
        document.getElementById('auth-password').value = '';
    } catch (err) {
        errorMsg.textContent = err.message;
        errorAlert.classList.remove('hidden');
    }
}

function handleLogout() {
    const user = getLoggedInUser();
    if (user) {
        socket.emit('unregister-user', user.id);
    }
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    showView('auth');
    showToast('Logged Out', 'You have logged out of your session.', 'info');
}

// --- DASHBOARD CONTROLLER ---

function initDashboard() {
    const user = getLoggedInUser();
    if (!user) return;

    // Display User Metadata
    document.getElementById('user-display-name').textContent = user.username;
    
    const roleBadge = document.getElementById('user-display-role');
    roleBadge.textContent = user.role;
    roleBadge.className = `badge ${user.role}`;

    // Adjust Dashboard Layout by Role
    const schedulerPanel = document.getElementById('teacher-scheduler-panel');
    const helperPanel = document.getElementById('student-helper-panel');

    if (user.role === 'teacher') {
        schedulerPanel.classList.remove('hidden');
        helperPanel.classList.add('hidden');
        loadStudentsDropdown(); // Fetch student list to populate scheduler dropdown
    } else {
        schedulerPanel.classList.add('hidden');
        helperPanel.classList.remove('hidden');
    }

    loadClasses();
}

async function loadStudentsDropdown() {
    const selectEl = document.getElementById('class-student');
    
    // Reset dropdown option
    selectEl.innerHTML = '<option value="" disabled selected>Choose a student...</option>';

    try {
        const response = await fetch('/api/students', {
            headers: getAuthHeaders()
        });

        if (!response.ok) throw new Error('Failed to load students');

        const students = await response.json();
        students.forEach(student => {
            const opt = document.createElement('option');
            opt.value = student.id;
            opt.textContent = student.username;
            selectEl.appendChild(opt);
        });
    } catch (err) {
        console.error('Students fetch error:', err);
        showToast('Sync Error', 'Could not fetch students for scheduler.', 'danger');
    }
}

async function handleScheduleSubmit(event) {
    event.preventDefault();
    
    const title = document.getElementById('class-title').value.trim();
    const studentId = document.getElementById('class-student').value;
    const scheduledTime = document.getElementById('class-time').value;

    try {
        const response = await fetch('/api/classes', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ title, studentId, scheduledTime })
        });

        const data = await response.json();

        if (!response.ok) throw new Error(data.error || 'Failed to schedule class');

        showToast('Success', 'Class scheduled successfully!', 'success');
        
        // Reset inputs
        document.getElementById('class-title').value = '';
        document.getElementById('class-student').value = '';
        document.getElementById('class-time').value = '';

        loadClasses();
    } catch (err) {
        showToast('Error', err.message, 'danger');
    }
}

async function loadClasses() {
    const container = document.getElementById('classes-list-container');
    const user = getLoggedInUser();
    if (!user) return;

    try {
        const response = await fetch('/api/classes', {
            headers: getAuthHeaders()
        });

        if (!response.ok) throw new Error('Failed to fetch classes');

        const classes = await response.json();
        
        // Update stats summary cards
        updateStatsSummary(classes);

        if (classes.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fa-regular fa-calendar-times"></i>
                    <p>No classes scheduled yet.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = ''; // Clear loaders

        classes.forEach(cls => {
            const dateObj = new Date(cls.scheduledTime);
            const formattedDate = dateObj.toLocaleDateString([], {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric'
            });
            const formattedTime = dateObj.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
            });

            const partnerName = user.role === 'teacher' ? cls.studentName : cls.teacherName;
            const partnerLabel = user.role === 'teacher' ? 'Student' : 'Teacher';
            
            const isCompleted = cls.status === 'completed';
            const statusClass = isCompleted ? 'status-completed' : 'status-scheduled';
            const statusLabel = isCompleted ? 'Completed' : 'Scheduled';

            // Check if class is happening today or soon (within 30 mins) for priority glow
            const diffMs = dateObj - new Date();
            const isStartingSoon = !isCompleted && diffMs > -3600000 && diffMs < 1800000; // scheduled now +/- 1hr
            const soonBadgeGlow = isStartingSoon ? 'style="border-left: 4px solid var(--warning);"' : '';

            // Card Builder
            const card = document.createElement('div');
            card.className = `class-item-card ${isStartingSoon ? 'starting-soon' : ''}`;
            if (isStartingSoon) {
                card.style.borderColor = 'var(--warning)';
                card.style.boxShadow = '0 0 10px rgba(245, 158, 11, 0.15)';
            }

            // Build card html content
            let actionButtonsHTML = '';
            if (!isCompleted) {
                // Both teacher and student can join
                actionButtonsHTML += `
                    <button class="btn btn-primary btn-small" onclick="enterClassroom('${cls.id}', '${cls.title}', '${cls.teacherName}', '${cls.studentName}')">
                        <i class="fa-solid fa-phone"></i> Join Session
                    </button>
                `;
                
                // Only teachers can mark complete
                if (user.role === 'teacher') {
                    actionButtonsHTML += `
                        <button class="btn btn-secondary btn-small btn-logout" onclick="markClassCompleted('${cls.id}', event)" title="Mark as Completed">
                            <i class="fa-solid fa-check"></i>
                        </button>
                    `;
                }
            } else {
                actionButtonsHTML = `
                    <span class="badge status-completed"><i class="fa-solid fa-check"></i> Done</span>
                `;
            }

            card.innerHTML = `
                <div class="class-details">
                    <h4>${cls.title}</h4>
                    <div class="class-meta">
                        <span><i class="fa-solid fa-user"></i> ${partnerLabel}: <strong>${partnerName}</strong></span>
                        <span><i class="fa-regular fa-calendar"></i> ${formattedDate}</span>
                        <span><i class="fa-regular fa-clock"></i> ${formattedTime}</span>
                        <span class="badge ${statusClass}">${statusLabel}</span>
                    </div>
                </div>
                <div class="class-actions">
                    ${actionButtonsHTML}
                </div>
            `;
            container.appendChild(card);
        });

    } catch (err) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-circle-exclamation text-danger"></i>
                <p>Failed to sync upcoming schedule. Check connection.</p>
            </div>
        `;
        console.error('Schedule loader error:', err);
    }
}

function updateStatsSummary(classes) {
    const totalCount = classes.length;
    const completedCount = classes.filter(c => c.status === 'completed').length;
    const pendingCount = totalCount - completedCount;

    document.getElementById('stat-total').textContent = totalCount;
    document.getElementById('stat-pending').textContent = pendingCount;
    document.getElementById('stat-completed').textContent = completedCount;
}

async function markClassCompleted(classId, event) {
    if (event) event.stopPropagation();

    if (!confirm('Are you sure you want to mark this class as completed?')) return;

    try {
        const response = await fetch(`/api/classes/${classId}/status`, {
            method: 'PATCH',
            headers: getAuthHeaders(),
            body: JSON.stringify({ status: 'completed' })
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to update class status');

        showToast('Class Completed', 'The class has been updated to completed status.', 'success');
        loadClasses();
    } catch (err) {
        showToast('Error', err.message, 'danger');
    }
}

// --- CLASSROOM ENTRY ---

function enterClassroom(classId, classTitle, teacherName, studentName) {
    const user = getLoggedInUser();
    if (!user) return;

    showView('classroom');
    startClassroom(classId, user, classTitle, teacherName, studentName);
}

function confirmLeaveClass() {
    if (confirm('Are you sure you want to exit the virtual classroom?')) {
        leaveClassroom();
        showView('dashboard');
        loadClasses();
        showToast('Left Classroom', 'You exited the virtual class session.', 'info');
    }
}

// --- CUSTOM TOAST NOTIFICATION UTILITY ---

function showToast(title, body, type = 'primary') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconClass = 'fa-info-circle';
    if (type === 'success') iconClass = 'fa-check-circle';
    if (type === 'warning') iconClass = 'fa-exclamation-triangle';
    if (type === 'danger') iconClass = 'fa-circle-exclamation';

    toast.innerHTML = `
        <div class="toast-header">
            <span><i class="fa-solid ${iconClass}"></i> ${title}</span>
            <button class="toast-close" onclick="dismissToast(this)">&times;</button>
        </div>
        <div class="toast-body">${body}</div>
    `;

    container.appendChild(toast);

    // Auto dismiss after 5 seconds
    setTimeout(() => {
        if (toast.parentNode) {
            toast.classList.add('toast-fadeout');
            setTimeout(() => {
                if (toast.parentNode) {
                    toast.remove();
                }
            }, 300);
        }
    }, 5000);
}

function dismissToast(btn) {
    const toast = btn.closest('.toast');
    if (toast) {
        toast.classList.add('toast-fadeout');
        setTimeout(() => toast.remove(), 300);
    }
}
