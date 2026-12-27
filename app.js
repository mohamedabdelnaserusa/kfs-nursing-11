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
let answeredState = {};

// --- دوال اللخبطة العشوائية (Fisher-Yates Shuffle) ---
function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function shuffleExamQuestions(questions) {
    return shuffleArray(questions).map((q) => {
        // نسخ السؤال عشان الأصل ميتأثرش
        const cloned = JSON.parse(JSON.stringify(q));

        // لو السؤال اختيار من متعدد فقط (MCQ) وأكتر من اختيارين
        if (cloned.type === 'mcq' && Array.isArray(cloned.options) && cloned.options.length > 2) {
            const hasFixedOption = cloned.options.some((opt) =>
                /all of the above|none of the above|both [a-d] and [a-d]|all of these/i.test(String(opt))
            );
            if (!hasFixedOption) {
                const correctText = cloned.options[cloned.answer];
                const newOptions = shuffleArray(cloned.options);
                const newAnswerIndex = newOptions.indexOf(correctText);
                if (newAnswerIndex !== -1) {
                    cloned.options = newOptions;
                    cloned.answer = newAnswerIndex;
                }
            }
        }
        return cloned;
    });
}

window.onload = () => {
    const grid = document.getElementById('subjects-grid');
    const bankSel = document.getElementById('admin-bank-subject');
    const examSel = document.getElementById('admin-exam-subject');
    const manageSel = document.getElementById('admin-manage-subject');

    subjects.forEach(sub => {
        const div = document.createElement('div');
        div.className = 'card';
        div.textContent = sub.name;
        div.onclick = () => openSubject(sub);
        grid.appendChild(div);

        const opt = `<option value="${sub.id}">${sub.name}</option>`;
        bankSel.innerHTML += opt;
        examSel.innerHTML += opt;
        manageSel.innerHTML += opt;
    });
};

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
    switchTab('unsolved');
    await loadSubjectData(sub.id);
}

function switchTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('unsolved-banks-list').classList.add('hidden');
    document.getElementById('solved-banks-list').classList.add('hidden');
    document.getElementById('exams-list').classList.add('hidden');

    if (tab === 'unsolved') {
        document.getElementById('tab-unsolved').classList.add('active');
        document.getElementById('unsolved-banks-list').classList.remove('hidden');
    } else if (tab === 'solved') {
        document.getElementById('tab-solved').classList.add('active');
        document.getElementById('solved-banks-list').classList.remove('hidden');
    } else {
        document.getElementById('tab-exams').classList.add('active');
        document.getElementById('exams-list').classList.remove('hidden');
    }
}

async function loadSubjectData(subjectId) {
    const loader = document.getElementById('loading-msg');
    const unsolvedContainer = document.getElementById('unsolved-banks-list');
    const solvedContainer = document.getElementById('solved-banks-list');
    const examsContainer = document.getElementById('exams-list');
    
    loader.classList.remove('hidden');
    unsolvedContainer.innerHTML = '';
    solvedContainer.innerHTML = '';
    examsContainer.innerHTML = '';

    const { data: banks } = await sb.from('banks').select('*').eq('subject_id', subjectId).order('id', { ascending: true });
    const { data: exams } = await sb.from('exams').select('*').eq('subject_id', subjectId).order('id', { ascending: true });

    loader.classList.add('hidden');
    currentExamsList = exams || [];

    const unsolvedBanks = (banks || []).filter(b => b.bank_type !== 'solved');
    const solvedBanks = (banks || []).filter(b => b.bank_type === 'solved');

    if (unsolvedBanks.length === 0) {
        unsolvedContainer.innerHTML = '<div class="item-row">لا توجد بنوك أسئلة غير محلولة مضافة لهذه المادة حتى الآن.</div>';
    } else {
        unsolvedBanks.forEach(b => {
            unsolvedContainer.innerHTML += `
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

    if (solvedBanks.length === 0) {
        solvedContainer.innerHTML = '<div class="item-row">لا توجد بنوك أسئلة محلولة مضافة لهذه المادة حتى الآن.</div>';
    } else {
        solvedBanks.forEach(b => {
            solvedContainer.innerHTML += `
                <div class="item-row">
                    <span><strong>✅ ${b.title}</strong></span>
                    <div>
                        <a href="${b.pdf_url}" target="_blank" download class="btn-outline">تحميل PDF</a>
                        <button class="btn-primary" onclick="openPdf('${b.title}', '${b.pdf_url}')">عرض الآن</button>
                    </div>
                </div>
            `;
        });
    }

    if (currentExamsList.length === 0) {
        examsContainer.innerHTML = '<div class="item-row">لا توجد امتحانات تفاعلية مضافة لهذه المادة حتى الآن.</div>';
    } else {
        // لو فيه أكتر من امتحان في المادة، نعرض زرار تلقائي للامتحان الشامل
        if (currentExamsList.length > 1) {
            const totalAllQuestions = currentExamsList.reduce((sum, ex) => sum + (ex.questions ? ex.questions.length : 0), 0);
            examsContainer.innerHTML += `
                <div class="item-row" style="border-inline-start-color: var(--primary);">
                    <span><strong>🔀 امتحان شامل (كل الأسئلة مخلوطة عشوائياً)</strong> (${totalAllQuestions} سؤال)</span>
                    <button class="btn-primary" onclick="startFullCombinedExam()">ابدأ الامتحان الشامل</button>
                </div>
            `;
        }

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

// --- تشغيل الامتحان الشامل (يجمع كل أسئلة المادة) ---
function startFullCombinedExam() {
    const allQuestions = currentExamsList.flatMap(ex => ex.questions || []);
    launchExam({
        title: `امتحان شامل — ${currentSubject ? currentSubject.name : ''}`,
        questions: shuffleExamQuestions(allQuestions)
    });
}

// --- محرك الامتحانات الفوري الاحترافي ---
function startExam(idx) {
    const originalExam = currentExamsList[idx];
    launchExam({
        title: originalExam.title,
        questions: shuffleExamQuestions(originalExam.questions || [])
    });
}

function launchExam(examObj) {
    activeExam = examObj;
    answeredState = {};
    hideAllViews();
    
    const quizView = document.getElementById('quiz-view');
    quizView.classList.remove('hidden');
    
    const total = activeExam.questions.length;
    quizView.innerHTML = `
        <button class="back-btn" onclick="backToTabs()">← إنهاء والعودة</button>
        <div class="quiz-top-bar">
            <h3 class="quiz-heading">📝 ${activeExam.title}</h3>
            <span class="live-score-badge" id="live-score">النتيجة المباشرة: 0 / ${total}</span>
        </div>
        <div id="questions-container"></div>
        <button id="submit-exam-btn" class="btn-primary full-width" onclick="showFinalSummary()">عرض التقرير النهائي للنتيجة</button>
        <div id="exam-result" class="result-box hidden"></div>
    `;

    const container = document.getElementById('questions-container');

    activeExam.questions.forEach((q, qIdx) => {
        const typeLabel = q.type === 'mcq' ? 'Multiple Choice' : (q.type === 'tf' ? 'True / False' : 'Matching');
        let html = `<div class="question-card" id="q-card-${qIdx}">`;
        html += `
            <div class="q-header">
                <span class="q-badge">${typeLabel}</span>
                <span style="color:#64748b; font-size:0.85rem;">Question ${qIdx + 1} of ${total}</span>
            </div>
            <div class="question-text">${qIdx + 1}. ${q.question}</div>
        `;

        if (q.type === 'mcq' || q.type === 'tf') {
            html += `<div id="opts-group-${qIdx}">`;
            q.options.forEach((opt, oIdx) => {
                html += `
                    <label class="option-label" id="opt-label-${qIdx}-${oIdx}" onclick="checkInstantOption(${qIdx}, ${oIdx})">
                        <input type="radio" name="q_${qIdx}" value="${oIdx}"> <span>${opt}</span>
                    </label>
                `;
            });
            html += `</div>`;
        } else if (q.type === 'matching') {
            q.pairs.forEach((pair, pIdx) => {
                let optionsHtml = `<option value="">-- Select Match --</option>`;
                q.choices.forEach((ch, cIdx) => {
                    optionsHtml += `<option value="${cIdx}">${ch}</option>`;
                });
                html += `
                    <div class="matching-row">
                        <span><strong>${pair.left}</strong></span>
                        <select id="match_${qIdx}_${pIdx}" onchange="checkInstantMatching(${qIdx})">${optionsHtml}</select>
                    </div>
                `;
            });
        }

        html += `<div class="feedback-banner hidden" id="feedback-${qIdx}"></div>`;
        html += `<div class="hint-box hidden" id="hint-${qIdx}">💡 <strong>Hint:</strong> ${q.hint || 'Review this concept in the question bank.'}</div>`;
        html += `</div>`;
        container.innerHTML += html;
    });
}

function checkInstantOption(qIdx, selectedIdx) {
    if (answeredState[qIdx] !== undefined) return; // منع تغيير الإجابة بعد التصحيح الفوري

    const q = activeExam.questions[qIdx];
    const isCorrect = (selectedIdx === q.answer);
    answeredState[qIdx] = isCorrect;

    const card = document.getElementById(`q-card-${qIdx}`);
    const feedback = document.getElementById(`feedback-${qIdx}`);
    const hintBox = document.getElementById(`hint-${qIdx}`);

    // تعطيل الخيارات وتلوين الصحيح والخاطئ
    q.options.forEach((_, oIdx) => {
        const lbl = document.getElementById(`opt-label-${qIdx}-${oIdx}`);
        lbl.classList.add('disabled-opt');
        if (oIdx === q.answer) {
            lbl.classList.add('opt-correct');
        } else if (oIdx === selectedIdx && !isCorrect) {
            lbl.classList.add('opt-wrong');
        }
    });

    feedback.classList.remove('hidden');
    if (isCorrect) {
        card.classList.add('correct-card');
        feedback.className = 'feedback-banner feedback-correct';
        feedback.innerHTML = '✅ Correct Answer! إجابة صحيحة';
    } else {
        card.classList.add('wrong-card');
        feedback.className = 'feedback-banner feedback-wrong';
        feedback.innerHTML = `❌ Incorrect! الإجابة الصحيحة هي: (${q.options[q.answer]})`;
        hintBox.classList.remove('hidden');
    }

    updateLiveScore();
}

function checkInstantMatching(qIdx) {
    const q = activeExam.questions[qIdx];
    let allSelected = true;
    let allCorrect = true;

    q.pairs.forEach((pair, pIdx) => {
        const val = document.getElementById(`match_${qIdx}_${pIdx}`).value;
        if (val === "") allSelected = false;
        else if (parseInt(val) !== pair.answerIndex) allCorrect = false;
    });

    if (!allSelected) return;

    answeredState[qIdx] = allCorrect;
    const card = document.getElementById(`q-card-${qIdx}`);
    const feedback = document.getElementById(`feedback-${qIdx}`);
    const hintBox = document.getElementById(`hint-${qIdx}`);

    card.classList.remove('correct-card', 'wrong-card');
    feedback.classList.remove('hidden');

    if (allCorrect) {
        card.classList.add('correct-card');
        feedback.className = 'feedback-banner feedback-correct';
        feedback.innerHTML = '✅ All Matches Correct! جميع الاختيارات صحيحة';
        hintBox.classList.add('hidden');
    } else {
        card.classList.add('wrong-card');
        feedback.className = 'feedback-banner feedback-wrong';
        feedback.innerHTML = '❌ Some matches are incorrect. راجع التلميح وعدّل اختيارك';
        hintBox.classList.remove('hidden');
    }

    updateLiveScore();
}

function updateLiveScore() {
    const total = activeExam.questions.length;
    const score = Object.values(answeredState).filter(v => v === true).length;
    document.getElementById('live-score').textContent = `النتيجة المباشرة: ${score} / ${total}`;
}

function showFinalSummary() {
    const total = activeExam.questions.length;
    const answeredCount = Object.keys(answeredState).length;
    const score = Object.values(answeredState).filter(v => v === true).length;
    const percent = Math.round((score / total) * 100);

    const resultBox = document.getElementById('exam-result');
    resultBox.classList.remove('hidden');
    resultBox.innerHTML = `
        <div>تمت الإجابة على ${answeredCount} من أصل ${total} سؤال</div>
        <div style="color: var(--primary); margin-top: 8px; font-size: 1.5rem;">النتيجة النهائية: ${score} / ${total} (${percent}%)</div>
    `;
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
    const bankType = document.getElementById('admin-bank-type').value;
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
    const fileName = `${subjectId}_${bankType}_${Date.now()}.pdf`;

    const { error: uploadError } = await sb.storage.from('pdfs').upload(fileName, file);
    if (uploadError) {
        alert('حدث خطأ أثناء رفع الملف: ' + uploadError.message);
        btn.disabled = false;
        btn.textContent = 'رفع وحفظ البنك';
        return;
    }

    const { data: publicUrlData } = sb.storage.from('pdfs').getPublicUrl(fileName);

    const { error: dbError } = await sb.from('banks').insert([
        { subject_id: subjectId, bank_type: bankType, title: title, pdf_url: publicUrlData.publicUrl }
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
        const badge = b.bank_type === 'solved' 
            ? '<span class="badge-solved">محلول</span>' 
            : '<span class="badge-unsolved">غير محلول</span>';
        list.innerHTML += `
            <div class="item-row">
                <span>📄 ${badge} ${b.title}</span>
                <button class="btn-danger" onclick="deleteItem('banks', ${b.id})">حذف</button>
            </div>
        `;
    });
    (exams || []).forEach(e => {
        list.innerHTML += `
            <div class="item-row">
                <span>📝 امتحان تفاعلي: ${e.title}</span>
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
