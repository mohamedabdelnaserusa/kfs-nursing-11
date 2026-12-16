// إعداد الاتصال بقاعدة بيانات Supabase الخاصة بك
const SUPABASE_URL = 'https://trfeuwgkuancyldlezyh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_UZ6pbd36EI6NBQBjhcs-kA_x_B_4lbn';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const subjects = [
    { id: 'psych_nursing', name: '1. تمريض النفسية نظري' },
    { id: 'psychiatry', name: '2. طب النفسية' },
    { id: 'geri_nursing', name: '3. تمريض المسنين النظري' },
    { id: 'geriatrics', name: '4. طب مسنين' },
    { id: 'alt_obgyn', name: '5. علاجات بديلة في النسا' },
    { id: 'human_rights', name: '6. حقوق الإنسان' },
    { id: 'english4', name: '7. إنجليزي 4' },
    { id: 'social_issues', name: '8. قضايا مجتمعية' }
];

let currentSubject = null;
let currentExamsList = [];
let activeExam = null;

// تهيئة الصفحة عند التحميل
window.onload = () => {
    const grid = document.getElementById('subjects-grid');
    const bankSel = document.getElementById('admin-bank-subject');
    const examSel = document.getElementById('admin-exam-subject');
    const manageSel = document.getElementById('admin-manage-subject');

    subjects.forEach(sub => {
        // كروت المواد للطلاب
        const div = document.createElement('div');
        div.className = 'card';
        div.textContent = sub.name;
        div.onclick = () => openSubject(sub);
        grid.appendChild(div);

        // قوائم الاختيار في لوحة الأدمن
        const opt = `<option value="${sub.id}">${sub.name}</option>`;
        bankSel.innerHTML += opt;
        examSel.innerHTML += opt;
        manageSel.innerHTML += opt;
    });
};

// --- التنقل للطلاب ---
function hideAllViews() {
    ['subjects-view', 'tabs-view', 'pdf-viewer-view', 'quiz-view', 'admin-panel'].forEach(id => {
        document.getElementById(id).classList.add('hidden');
    });
}

function showSubjects() {
    hideAllViews();
    document.getElementById('subjects-view').classList.remove('hidden');
}

function backToTabs() {
    hideAllViews();
    document.getElementById('tabs-view').classList.remove('hidden');
}

async function openSubject(sub) {
    currentSubject = sub;
    hideAllViews();
    document.getElementById('tabs-view').classList.remove('hidden');
    document.getElementById('selected-subject-title').textContent = sub.name;
    switchTab('banks');
    await loadSubjectData(sub.id);
}

function switchTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    if (tab === 'banks') {
        document.querySelectorAll('.tab-btn')[0].classList.add('active');
        document.getElementById('banks-list').classList.remove('hidden');
        document.getElementById('exams-list').classList.add('hidden');
    } else {
        document.querySelectorAll('.tab-btn')[1].classList.add('active');
        document.getElementById('exams-list').classList.remove('hidden');
        document.getElementById('banks-list').classList.add('hidden');
    }
}

async function loadSubjectData(subjectId) {
    const loader = document.getElementById('loading-msg');
    const banksContainer = document.getElementById('banks-list');
    const examsContainer = document.getElementById('exams-list');
    
    loader.classList.remove('hidden');
    banksContainer.innerHTML = '';
    examsContainer.innerHTML = '';

    // جلب البنوك والامتحانات من Supabase
    const { data: banks } = await sb.from('banks').select('*').eq('subject_id', subjectId).order('id', { ascending: true });
    const { data: exams } = await sb.from('exams').select('*').eq('subject_id', subjectId).order('id', { ascending: true });

    loader.classList.add('hidden');
    currentExamsList = exams || [];

    // عرض البنوك
    if (!banks || banks.length === 0) {
        banksContainer.innerHTML = '<div class="item-row">لا توجد بنوك أسئلة مضافة لهذه المادة حتى الآن.</div>';
    } else {
        banks.forEach(b => {
            banksContainer.innerHTML += `
                <div class="item-row">
                    <span><strong>📄 ${b.title}</strong></span>
                    <div>
                        <a href="${b.pdf_url}" target="_blank" download class="btn-outline">تحميل PDF</a>
                        <button class="btn-primary" onclick="openPdf('${b.title}', '${b.pdf_url}')">عرض الآن</button>
                    </div>
                </div>
            `;
        });
    }

    // عرض الامتحانات
    if (currentExamsList.length === 0) {
        examsContainer.innerHTML = '<div class="item-row">لا توجد امتحانات تفاعلية مضافة لهذه المادة حتى الآن.</div>';
    } else {
        currentExamsList.forEach((ex, idx) => {
            examsContainer.innerHTML += `
                <div class="item-row">
                    <span><strong>📝 ${ex.title}</strong> (${ex.questions.length} سؤال)</span>
                    <button class="btn-primary" onclick="startExam(${idx})">ابدأ الامتحان</button>
                </div>
            `;
        });
    }
}

function openPdf(title, url) {
    hideAllViews();
    document.getElementById('pdf-viewer-view').classList.remove('hidden');
    document.getElementById('pdf-title').textContent = title;
    document.getElementById('pdf-download-link').href = url;
    document.getElementById('pdf-frame').src = `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
}

// --- محرك الامتحانات ---
function startExam(idx) {
    activeExam = currentExamsList[idx];
    hideAllViews();
    document.getElementById('quiz-view').classList.remove('hidden');
    document.getElementById('quiz-title').textContent = activeExam.title;
    document.getElementById('exam-result').classList.add('hidden');

    const container = document.getElementById('questions-container');
    container.innerHTML = '';

    activeExam.questions.forEach((q, qIdx) => {
        let html = `<div class="question-card" id="q-card-${qIdx}">`;
        html += `<div class="question-text">${qIdx + 1}. ${q.question}</div>`;

        if (q.type === 'mcq' || q.type === 'tf') {
            q.options.forEach((opt, oIdx) => {
                html += `
                    <label class="option-label">
                        <input type="radio" name="q_${qIdx}" value="${oIdx}"> ${opt}
                    </label>
                `;
            });
        } else if (q.type === 'matching') {
            q.pairs.forEach((pair, pIdx) => {
                let optionsHtml = `<option value="">-- Select Answer --</option>`;
                q.choices.forEach((ch, cIdx) => {
                    optionsHtml += `<option value="${cIdx}">${ch}</option>`;
                });
                html += `
                    <div class="matching-row">
                        <span>${pair.left}</span>
                        <select id="match_${qIdx}_${pIdx}">${optionsHtml}</select>
                    </div>
                `;
            });
        }

        html += `<div class="hint-box hidden" id="hint-${qIdx}">💡 <strong>Hint:</strong> ${q.hint || 'راجع هذا الجزء في البنك مرة أخرى.'}</div>`;
        html += `</div>`;
        container.innerHTML += html;
    });
}

function gradeExam() {
    let score = 0;
    const total = activeExam.questions.length;

    activeExam.questions.forEach((q, qIdx) => {
        const card = document.getElementById(`q-card-${qIdx}`);
        const hintBox = document.getElementById(`hint-${qIdx}`);
        card.classList.remove('correct-border', 'wrong-border');
        hintBox.classList.add('hidden');

        let isCorrect = false;

        if (q.type === 'mcq' || q.type === 'tf') {
            const selected = document.querySelector(`input[name="q_${qIdx}"]:checked`);
            if (selected && parseInt(selected.value) === q.answer) isCorrect = true;
        } else if (q.type === 'matching') {
            isCorrect = true;
            q.pairs.forEach((pair, pIdx) => {
                const val = document.getElementById(`match_${qIdx}_${pIdx}`).value;
                if (val === "" || parseInt(val) !== pair.answerIndex) isCorrect = false;
            });
        }

        if (isCorrect) {
            score++;
            card.classList.add('correct-border');
        } else {
            card.classList.add('wrong-border');
            hintBox.classList.remove('hidden');
        }
    });

    const resultBox = document.getElementById('exam-result');
    resultBox.classList.remove('hidden');
    resultBox.innerHTML = `النتيجة النهائية: ${score} من ${total} (${Math.round((score / total) * 100)}%)`;
    resultBox.scrollIntoView({ behavior: 'smooth' });
}

// --- نظام الأدمن ---
async function openAdminModal() {
    const { data: { session } } = await sb.auth.getSession();
    if (session) {
        showAdminPanel();
    } else {
        document.getElementById('login-modal').classList.remove('hidden');
    }
}

function closeLoginModal() {
    document.getElementById('login-modal').classList.add('hidden');
    document.getElementById('login-error').textContent = '';
}

async function adminLogin() {
    const email = document.getElementById('admin-email').value;
    const password = document.getElementById('admin-password').value;
    const errEl = document.getElementById('login-error');
    errEl.textContent = 'جاري التحقق...';

    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
        errEl.textContent = 'بيانات الدخول غير صحيحة!';
    } else {
        closeLoginModal();
        showAdminPanel();
    }
}

async function adminLogout() {
    await sb.auth.signOut();
    showSubjects();
}

function showAdminPanel() {
    hideAllViews();
    document.getElementById('admin-panel').classList.remove('hidden');
    loadAdminItems();
}

function closeAdminPanel() {
    showSubjects();
}

async function uploadBank() {
    const subjectId = document.getElementById('admin-bank-subject').value;
    const title = document.getElementById('admin-bank-title').value.trim();
    const fileInput = document.getElementById('admin-bank-file');
    const btn = document.getElementById('upload-bank-btn');

    if (!title || fileInput.files.length === 0) {
        alert('يرجى كتابة اسم البنك واختيار ملف PDF أولاً.');
        return;
    }

    btn.disabled = true;
    btn.textContent = 'جاري الرفع...';

    const file = fileInput.files[0];
    const fileName = `${subjectId}_${Date.now()}.pdf`;

    // 1. رفع الملف إلى Supabase Storage
    const { error: uploadError } = await sb.storage.from('pdfs').upload(fileName, file);
    if (uploadError) {
        alert('حدث خطأ أثناء رفع الملف: ' + uploadError.message);
        btn.disabled = false;
        btn.textContent = 'رفع وحفظ البنك';
        return;
    }

    // 2. الحصول على الرابط العام للملف
    const { data: publicUrlData } = sb.storage.from('pdfs').getPublicUrl(fileName);

    // 3. حفظ البيانات في جدول banks
    const { error: dbError } = await sb.from('banks').insert([
        { subject_id: subjectId, title: title, pdf_url: publicUrlData.publicUrl }
    ]);

    btn.disabled = false;
    btn.textContent = 'رفع وحفظ البنك';

    if (dbError) {
        alert('خطأ في قاعدة البيانات: ' + dbError.message);
    } else {
        alert('تم رفع البنك بنجاح!');
        document.getElementById('admin-bank-title').value = '';
        fileInput.value = '';
        loadAdminItems();
    }
}

async function uploadExam() {
    const subjectId = document.getElementById('admin-exam-subject').value;
    const title = document.getElementById('admin-exam-title').value.trim();
    const jsonText = document.getElementById('admin-exam-json').value.trim();
    const btn = document.getElementById('upload-exam-btn');

    if (!title || !jsonText) {
        alert('يرجى إدخال اسم الامتحان وكود الأسئلة.');
        return;
    }

    let parsedQuestions;
    try {
        parsedQuestions = JSON.parse(jsonText);
    } catch (e) {
        alert('صيغة JSON غير صحيحة! تأكد من نسخ الكود كاملاً بدون نقص.');
        return;
    }

    btn.disabled = true;
    btn.textContent = 'جاري الحفظ...';

    const { error } = await sb.from('exams').insert([
        { subject_id: subjectId, title: title, questions: parsedQuestions }
    ]);

    btn.disabled = false;
    btn.textContent = 'حفظ ونشر الامتحان';

    if (error) {
        alert('خطأ أثناء حفظ الامتحان: ' + error.message);
    } else {
        alert('تم نشر الامتحان بنجاح!');
        document.getElementById('admin-exam-title').value = '';
        document.getElementById('admin-exam-json').value = '';
        loadAdminItems();
    }
}

async function loadAdminItems() {
    const subjectId = document.getElementById('admin-manage-subject').value;
    const list = document.getElementById('admin-items-list');
    list.innerHTML = 'جاري التحميل...';

    const { data: banks } = await sb.from('banks').select('*').eq('subject_id', subjectId);
    const { data: exams } = await sb.from('exams').select('*').eq('subject_id', subjectId);

    list.innerHTML = '';
    (banks || []).forEach(b => {
        list.innerHTML += `
            <div class="item-row">
                <span>📄 بنك: ${b.title}</span>
                <button class="btn-danger" onclick="deleteItem('banks', ${b.id})">حذف</button>
            </div>
        `;
    });
    (exams || []).forEach(e => {
        list.innerHTML += `
            <div class="item-row">
                <span>📝 امتحان: ${e.title}</span>
                <button class="btn-danger" onclick="deleteItem('exams', ${e.id})">حذف</button>
            </div>
        `;
    });

    if (list.innerHTML === '') list.innerHTML = '<p>لا يوجد محتوى مضاف لهذه المادة بعد.</p>';
}

async function deleteItem(table, id) {
    if (!confirm('هل أنت متأكد من حذف هذا العنصر نهائياً؟')) return;
    await sb.from(table).delete().eq('id', id);
    loadAdminItems();
}
