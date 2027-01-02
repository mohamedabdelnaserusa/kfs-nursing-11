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
let currentAdminBanks = [];
let currentAdminExams = [];
let isReorderingAdmin = false;
let currentCombinedQuestions = [];
let activeExam = null;
let activeExamKey = null;
let answeredState = {};
let examTimerInterval = null;
let examRemainingSeconds = 0;
let timerRunning = false;
let currentFilterMode = 'all';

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
        const cloned = JSON.parse(JSON.stringify(q));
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

// --- أدوات الحفظ التلقائي (Auto-Save) ---
function saveExamProgress() {
    if (!activeExamKey || !activeExam) return;
    try {
        localStorage.setItem(activeExamKey, JSON.stringify({
            title: activeExam.title,
            questions: activeExam.questions,
            answeredState: answeredState,
            remainingSeconds: examRemainingSeconds,
            savedAt: Date.now()
        }));
    } catch (e) {}
}

function clearExamProgress(key) {
    try { localStorage.removeItem(key || activeExamKey); } catch (e) {}
}

function getSavedProgress(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function stopExamTimer() {
    if (examTimerInterval) {
        clearInterval(examTimerInterval);
        examTimerInterval = null;
    }
    timerRunning = false;
}

async function isAdminLoggedIn() {
    const { data: { session } } = await sb.auth.getSession();
    return !!session;
}

window.onload = () => {
    const grid = document.getElementById('subjects-grid');
    const bankSel = document.getElementById('admin-bank-subject');
    const examSel = document.getElementById('admin-exam-subject');
    const manageSel = document.getElementById('admin-manage-subject');

    let optionsHtml = '';
    subjects.forEach(sub => {
        const div = document.createElement('div');
        div.className = 'card';
        div.textContent = sub.name;
        div.onclick = () => openSubject(sub);
        grid.appendChild(div);
        optionsHtml += `<option value="${sub.id}">${sub.name}</option>`;
    });

    bankSel.innerHTML = optionsHtml;
    examSel.innerHTML = optionsHtml;
    manageSel.innerHTML = optionsHtml;
};

function hideAllViews() {
    stopExamTimer();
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
    if (currentSubject) loadSubjectData(currentSubject.id);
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
    document.getElementById('notes-list').classList.add('hidden');

    if (tab === 'unsolved') {
        document.getElementById('tab-unsolved').classList.add('active');
        document.getElementById('unsolved-banks-list').classList.remove('hidden');
    } else if (tab === 'solved') {
        document.getElementById('tab-solved').classList.add('active');
        document.getElementById('solved-banks-list').classList.remove('hidden');
    } else if (tab === 'notes') {
        document.getElementById('tab-notes').classList.add('active');
        document.getElementById('notes-list').classList.remove('hidden');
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
    const notesContainer = document.getElementById('notes-list');

    loader.classList.remove('hidden');
    unsolvedContainer.innerHTML = '';
    solvedContainer.innerHTML = '';
    examsContainer.innerHTML = '';
    notesContainer.innerHTML = '';

    const [isAdmin, { data: banks }, { data: exams }] = await Promise.all([
        isAdminLoggedIn(),
        sb.from('banks').select('*').eq('subject_id', subjectId).order('sort_order', { ascending: true }).order('id', { ascending: true }),
        sb.from('exams').select('*').eq('subject_id', subjectId).order('sort_order', { ascending: true }).order('id', { ascending: true })
    ]);

    loader.classList.add('hidden');
    const allExams = exams || [];

    // عرض كل الامتحانات في القائمة (المفتوحة والمغلقة)
    currentExamsList = allExams;

    // الأسئلة اللي تدخل في "امتحان شامل (كل الأسئلة)" (المفعّل لها include_in_all فقط)
    const randomPoolExams = allExams.filter(ex => ex.include_in_all !== false);
    currentCombinedQuestions = randomPoolExams.flatMap(ex => ex.questions || []);

    const unsolvedBanks = (banks || []).filter(b => b.bank_type !== 'solved' && b.bank_type !== 'notes');
    const solvedBanks = (banks || []).filter(b => b.bank_type === 'solved');
    const notesBooks = (banks || []).filter(b => b.bank_type === 'notes');

    if (unsolvedBanks.length === 0) {
        unsolvedContainer.innerHTML = '<div class="item-row">لا توجد بنوك أسئلة غير محلولة مضافة لهذه المادة حتى الآن.</div>';
    } else {
        unsolvedContainer.innerHTML = unsolvedBanks.map(b => `
            <div class="item-row">
                <span><strong>📄 ${b.title}</strong></span>
                <div>
                    <a href="${b.pdf_url}" target="_blank" download class="btn-outline">تحميل PDF</a>
                    <button class="btn-primary" onclick='openPdf(${JSON.stringify(b.title)}, ${JSON.stringify(b.pdf_url)})'>عرض الآن</button>
                </div>
            </div>
        `).join('');
    }

    if (solvedBanks.length === 0) {
        solvedContainer.innerHTML = '<div class="item-row">لا توجد بنوك أسئلة محلولة مضافة لهذه المادة حتى الآن.</div>';
    } else {
        solvedContainer.innerHTML = solvedBanks.map(b => `
            <div class="item-row">
                <span><strong>✅ ${b.title}</strong></span>
                <div>
                    <a href="${b.pdf_url}" target="_blank" download class="btn-outline">تحميل PDF</a>
                    <button class="btn-primary" onclick='openPdf(${JSON.stringify(b.title)}, ${JSON.stringify(b.pdf_url)})'>عرض الآن</button>
                </div>
            </div>
        `).join('');
    }

    if (notesBooks.length === 0) {
        notesContainer.innerHTML = '<div class="item-row">لا توجد كتب أو ملخصات مضافة لهذه المادة حتى الآن.</div>';
    } else {
        notesContainer.innerHTML = notesBooks.map(b => `
            <div class="item-row">
                <span><strong>📚 ${b.title}</strong></span>
                <div>
                    <a href="${b.pdf_url}" target="_blank" download class="btn-outline">تحميل PDF</a>
                    <button class="btn-primary" onclick='openPdf(${JSON.stringify(b.title)}, ${JSON.stringify(b.pdf_url)})'>عرض الآن</button>
                </div>
            </div>
        `).join('');
    }

    if (currentExamsList.length === 0 && currentCombinedQuestions.length === 0) {
        examsContainer.innerHTML = '<div class="item-row">لا توجد امتحانات تفاعلية مضافة لهذه المادة حتى الآن.</div>';
    } else {
        let examsHtml = '';
        if (currentCombinedQuestions.length > 0 && randomPoolExams.length > 1) {
            const fullKey = `batch11_prog_full_${subjectId}`;
            const savedFull = getSavedProgress(fullKey);
            const resumeFullBtn = savedFull ? `<button class="btn-outline" onclick="resumeSavedExam('${fullKey}')">⏯️ استكمال (${Object.keys(savedFull.answeredState || {}).length}/${savedFull.questions.length})</button>` : '';
            examsHtml += `
                <div class="item-row" style="border-inline-start-color: var(--primary);">
                    <span><strong>🔀 امتحان شامل (كل الأسئلة)</strong> (${currentCombinedQuestions.length} سؤال)</span>
                    <div>
                        ${resumeFullBtn}
                        <button class="btn-outline" onclick="startFullCombinedExam(false)">🔢 مرتب</button>
                        <button class="btn-primary" onclick="startFullCombinedExam(true)">🔀 عشوائي</button>
                    </div>
                </div>
            `;
        }

        currentExamsList.forEach((ex, idx) => {
            const isLockedForStudent = !isAdmin && ex.is_published === false;
            const progKey = `batch11_prog_${ex.id}`;
            const saved = getSavedProgress(progKey);
            const resumeBtn = (!isLockedForStudent && saved)
                ? `<button class="btn-outline" onclick="resumeSavedExam('${progKey}')">⏯️ استكمال (${Object.keys(saved.answeredState || {}).length}/${saved.questions.length})</button>`
                : '';
            const lockedBadge = ex.is_published === false
                ? '<span class="badge-unsolved" style="color:var(--danger);border:1px solid var(--danger);">🔒 مغلق</span>'
                : '';

            const actionBtns = isLockedForStudent
                ? `<button class="btn-outline" style="opacity:.7;color:var(--danger);border-color:var(--danger);" onclick="alert('🔒 هذا الامتحان مغلق حالياً')">🔒 مغلق</button>`
                : `
                    ${resumeBtn}
                    <button class="btn-outline" onclick="startExam(${idx}, false)">🔢 مرتب</button>
                    <button class="btn-primary" onclick="startExam(${idx}, true)">🔀 عشوائي</button>
                `;

            examsHtml += `
                <div class="item-row">
                    <span><strong>📝 ${ex.title}</strong> ${lockedBadge} (${ex.questions ? ex.questions.length : 0} سؤال)</span>
                    <div>
                        ${actionBtns}
                    </div>
                </div>
            `;
        });
        examsContainer.innerHTML = examsHtml;
    }
}

function openPdf(title, url) {
    hideAllViews();
    document.getElementById('pdf-viewer-view').classList.remove('hidden');
    document.getElementById('pdf-title').textContent = title;
    document.getElementById('pdf-download-link').href = url;
    document.getElementById('pdf-frame').src = `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
}

// --- تشغيل الامتحان الشامل (مرتب أو عشوائي) ---
function startFullCombinedExam(shouldShuffle = true) {
    const key = `batch11_prog_full_${currentSubject.id}`;
    clearExamProgress(key);
    const preparedQuestions = shouldShuffle
        ? shuffleExamQuestions(currentCombinedQuestions)
        : JSON.parse(JSON.stringify(currentCombinedQuestions));
    launchExam({
        title: `امتحان شامل (${shouldShuffle ? 'عشوائي' : 'مرتب'}) — ${currentSubject ? currentSubject.name : ''}`,
        questions: preparedQuestions
    }, key, {}, null);
}

// --- تشغيل امتحان عادي (مرتب أو عشوائي) ---
async function startExam(idx, shouldShuffle = true) {
    const originalExam = currentExamsList[idx];
    const isAdmin = await isAdminLoggedIn();
    if (!isAdmin && originalExam.is_published === false) {
        alert('🔒 هذا الامتحان مغلق حالياً');
        return;
    }

    const key = `batch11_prog_${originalExam.id}`;
    clearExamProgress(key);
    const rawQuestions = originalExam.questions || [];
    const preparedQuestions = shouldShuffle
        ? shuffleExamQuestions(rawQuestions)
        : JSON.parse(JSON.stringify(rawQuestions));
    launchExam({
        title: `${originalExam.title} (${shouldShuffle ? 'عشوائي' : 'مرتب'})`,
        questions: preparedQuestions
    }, key, {}, null);
}

// --- استكمال محاولة محفوظة ---
function resumeSavedExam(key) {
    const saved = getSavedProgress(key);
    if (!saved) return;
    launchExam({
        title: saved.title,
        questions: saved.questions
    }, key, saved.answeredState || {}, saved.remainingSeconds);
}

// --- إعادة الأسئلة اللي الطالب غلط فيها فقط ---
function retryWrongOnly() {
    if (!activeExam) return;
    const wrongQuestions = activeExam.questions.filter((_, idx) => answeredState[idx] === false);
    if (wrongQuestions.length === 0) {
        alert('ممتاز! مفيش أسئلة غلط عشان تعيدها.');
        return;
    }
    launchExam({
        title: `مراجعة الأخطاء — ${activeExam.title}`,
        questions: shuffleExamQuestions(wrongQuestions)
    }, null, {}, null);
}

function formatTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toggleExamTimer() {
    const btn = document.getElementById('timer-toggle-btn');
    if (!btn) return;
    if (timerRunning) {
        stopExamTimer();
        btn.textContent = `⏱️ ${formatTimer(examRemainingSeconds)} (متوقف)`;
    } else {
        timerRunning = true;
        btn.textContent = `⏱️ ${formatTimer(examRemainingSeconds)}`;
        examTimerInterval = setInterval(() => {
            if (examRemainingSeconds <= 0) {
                stopExamTimer();
                btn.textContent = '⏱️ انتهى الوقت!';
                showFinalSummary();
                return;
            }
            examRemainingSeconds--;
            btn.textContent = `⏱️ ${formatTimer(examRemainingSeconds)}`;
            if (examRemainingSeconds % 10 === 0) saveExamProgress();
        }, 1000);
    }
}

function filterQuestions(mode) {
    currentFilterMode = mode;
    activeExam.questions.forEach((_, idx) => {
        const card = document.getElementById(`q-card-${idx}`);
        if (!card) return;
        const st = answeredState[idx];
        if (mode === 'all') {
            card.classList.remove('hidden');
        } else if (mode === 'unanswered') {
            card.classList.toggle('hidden', st !== undefined);
        } else if (mode === 'wrong') {
            card.classList.toggle('hidden', st !== false);
        }
    });
}

function jumpToQuestion(qIdx) {
    const card = document.getElementById(`q-card-${qIdx}`);
    if (!card) return;
    card.classList.remove('hidden');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function toggleManualHint(qIdx) {
    const hintBox = document.getElementById(`hint-${qIdx}`);
    if (hintBox) hintBox.classList.toggle('hidden');
}

async function reportQuestionError(qIdx) {
    if (!activeExam) return;
    const q = activeExam.questions[qIdx];
    const note = prompt(`إبلاغ عن خطأ في السؤال رقم ${qIdx + 1}:\nاكتب ملاحظتك باختصار (مثلاً: الإجابة الصح B مش A):`);
    if (!note || !note.trim()) return;

    const { error } = await sb.from('question_reports').insert([{
        subject_id: currentSubject ? currentSubject.id : 'unknown',
        exam_title: activeExam.title,
        question_text: q.question,
        note: note.trim()
    }]);

    if (error) {
        alert('تعذر إرسال البلاغ حالياً. تأكد من إنشاء جدول question_reports في Supabase.');
    } else {
        alert('✅ تم إرسال البلاغ بنجاح لمراجعة الأدمن. شكراً ليك!');
    }
}

// --- محرك الامتحانات الفوري الاحترافي (مُسرَّع) ---
function launchExam(examObj, storageKey, initialAnsweredState, savedSeconds) {
    stopExamTimer();
    activeExam = examObj;
    activeExamKey = storageKey;
    answeredState = { ...initialAnsweredState };
    currentFilterMode = 'all';

    const total = activeExam.questions.length;
    examRemainingSeconds = (typeof savedSeconds === 'number' && savedSeconds > 0) ? savedSeconds : (total * 60);

    hideAllViews();
    const quizView = document.getElementById('quiz-view');
    quizView.classList.remove('hidden');

    let navButtonsHtml = '';
    for (let i = 0; i < total; i++) {
        const st = answeredState[i];
        const bg = st === true ? 'background:var(--success);color:#fff;' : (st === false ? 'background:var(--danger);color:#fff;' : 'background:var(--soft);color:var(--text);');
        navButtonsHtml += `<button type="button" id="q-nav-${i}" onclick="jumpToQuestion(${i})" style="min-width:34px;height:34px;border:0;border-radius:8px;font-weight:600;font-size:.8rem;cursor:pointer;${bg}">${i + 1}</button>`;
    }

    quizView.innerHTML = `
        <button class="back-btn" onclick="backToTabs()">← إنهاء والعودة (يتم الحفظ تلقائياً)</button>
        <div class="quiz-top-bar">
            <h3 class="quiz-heading">📝 ${activeExam.title}</h3>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <button type="button" id="timer-toggle-btn" class="admin-toggle-btn" style="min-height:36px;padding:4px 10px;background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.25);" onclick="toggleExamTimer()">⏱️ ${formatTimer(examRemainingSeconds)} (اضغط للتشغيل)</button>
                <span class="live-score-badge" id="live-score">النتيجة المباشرة: 0 / ${total}</span>
            </div>
        </div>

        <div class="admin-card" style="margin-bottom:14px;padding:12px;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                <button type="button" class="btn-outline" style="min-height:34px;padding:4px 10px;font-size:.82rem;" onclick="filterQuestions('all')">الكل (${total})</button>
                <button type="button" class="btn-outline" style="min-height:34px;padding:4px 10px;font-size:.82rem;" onclick="filterQuestions('unanswered')">غير المحلولة فقط</button>
                <button type="button" class="btn-outline" style="min-height:34px;padding:4px 10px;font-size:.82rem;" onclick="filterQuestions('wrong')">الأخطاء فقط</button>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;max-height:110px;overflow-y:auto;">${navButtonsHtml}</div>
        </div>

        <div id="questions-container"></div>
        <button id="submit-exam-btn" class="btn-primary full-width" onclick="showFinalSummary()">عرض التقرير النهائي للنتيجة</button>
        <div id="exam-result" class="result-box hidden"></div>
    `;

    const container = document.getElementById('questions-container');
    let allQuestionsHtml = '';

    activeExam.questions.forEach((q, qIdx) => {
        const typeLabel = q.type === 'mcq' ? 'Multiple Choice' : (q.type === 'tf' ? 'True / False' : 'Matching');
        const st = answeredState[qIdx];
        const cardClass = st === true ? 'question-card correct-card' : (st === false ? 'question-card wrong-card' : 'question-card');

        allQuestionsHtml += `<div class="${cardClass}" id="q-card-${qIdx}">`;
        allQuestionsHtml += `
            <div class="q-header" style="flex-wrap:wrap;gap:6px;">
                <span class="q-badge">${typeLabel}</span>
                <div style="display:flex;gap:6px;align-items:center;">
                    <span style="color:#64748b; font-size:0.85rem;">Question ${qIdx + 1} of ${total}</span>
                    <button type="button" onclick="toggleManualHint(${qIdx})" style="border:1px solid var(--line);background:var(--hint-bg);color:var(--hint);border-radius:8px;padding:2px 8px;font-size:.75rem;cursor:pointer;">💡 تلميح</button>
                    <button type="button" onclick="reportQuestionError(${qIdx})" style="border:1px solid var(--line);background:var(--soft);color:var(--danger);border-radius:8px;padding:2px 8px;font-size:.75rem;cursor:pointer;">⚠️ إبلاغ</button>
                </div>
            </div>
            <div class="question-text">${qIdx + 1}. ${q.question}</div>
        `;

        if (q.type === 'mcq' || q.type === 'tf') {
            allQuestionsHtml += `<div id="opts-group-${qIdx}">`;
            q.options.forEach((opt, oIdx) => {
                const disabledCls = st !== undefined ? 'disabled-opt' : '';
                const correctCls = (st !== undefined && oIdx === q.answer) ? 'opt-correct' : '';
                allQuestionsHtml += `
                    <label class="option-label ${disabledCls} ${correctCls}" id="opt-label-${qIdx}-${oIdx}" onclick="checkInstantOption(${qIdx}, ${oIdx})">
                        <input type="radio" name="q_${qIdx}" value="${oIdx}"> <span>${opt}</span>
                    </label>
                `;
            });
            allQuestionsHtml += `</div>`;
        } else if (q.type === 'matching') {
            q.pairs.forEach((pair, pIdx) => {
                let optionsHtml = `<option value="">-- Select Match --</option>`;
                q.choices.forEach((ch, cIdx) => {
                    optionsHtml += `<option value="${cIdx}">${ch}</option>`;
                });
                allQuestionsHtml += `
                    <div class="matching-row">
                        <span><strong>${pair.left}</strong></span>
                        <select id="match_${qIdx}_${pIdx}" onchange="checkInstantMatching(${qIdx})">${optionsHtml}</select>
                    </div>
                `;
            });
        }

        const fbHidden = st === undefined ? 'hidden' : '';
        const fbClass = st === true ? 'feedback-banner feedback-correct' : 'feedback-banner feedback-wrong';
        const fbText = st === true ? '✅ Correct Answer! إجابة صحيحة' : (st === false ? `❌ Incorrect! الإجابة الصحيحة هي: (${q.options ? q.options[q.answer] : ''})` : '');

        allQuestionsHtml += `<div class="${fbClass} ${fbHidden}" id="feedback-${qIdx}">${fbText}</div>`;
        allQuestionsHtml += `<div class="hint-box ${st === false ? '' : 'hidden'}" id="hint-${qIdx}" dir="rtl" style="white-space:pre-line;text-align:right;">💡 <strong>Hint:</strong> ${q.hint || 'Review this concept in the question bank.'}</div>`;
        allQuestionsHtml += `</div>`;
    });

    container.innerHTML = allQuestionsHtml;
    updateLiveScore();
}

function updateNavButton(qIdx, isCorrect) {
    const navBtn = document.getElementById(`q-nav-${qIdx}`);
    if (!navBtn) return;
    navBtn.style.background = isCorrect ? 'var(--success)' : 'var(--danger)';
    navBtn.style.color = '#fff';
}

function checkInstantOption(qIdx, selectedIdx) {
    if (answeredState[qIdx] !== undefined) return;

    const q = activeExam.questions[qIdx];
    const isCorrect = (selectedIdx === q.answer);
    answeredState[qIdx] = isCorrect;

    const card = document.getElementById(`q-card-${qIdx}`);
    const feedback = document.getElementById(`feedback-${qIdx}`);
    const hintBox = document.getElementById(`hint-${qIdx}`);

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

    updateNavButton(qIdx, isCorrect);
    updateLiveScore();
    saveExamProgress();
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

    updateNavButton(qIdx, allCorrect);
    updateLiveScore();
    saveExamProgress();
}

function updateLiveScore() {
    if (!activeExam) return;
    const total = activeExam.questions.length;
    const score = Object.values(answeredState).filter(v => v === true).length;
    const el = document.getElementById('live-score');
    if (el) el.textContent = `النتيجة المباشرة: ${score} / ${total}`;
}

function showFinalSummary() {
    const total = activeExam.questions.length;
    const answeredCount = Object.keys(answeredState).length;
    const score = Object.values(answeredState).filter(v => v === true).length;
    const wrongCount = Object.values(answeredState).filter(v => v === false).length;
    const percent = Math.round((score / total) * 100);

    const retryBtn = wrongCount > 0
        ? `<button type="button" class="btn-danger" style="margin-top:14px;" onclick="retryWrongOnly()">🔁 إعادة الأسئلة التي أخطأت فيها فقط (${wrongCount} سؤال)</button>`
        : `<div style="color:var(--success);margin-top:10px;">🎉 ممتاز جداً! مفيش أي أخطاء!</div>`;

    const resultBox = document.getElementById('exam-result');
    resultBox.classList.remove('hidden');
    resultBox.innerHTML = `
        <div>تمت الإجابة على ${answeredCount} من أصل ${total} سؤال</div>
        <div style="color: var(--primary); margin-top: 8px; font-size: 1.5rem;">النتيجة النهائية: ${score} / ${total} (${percent}%)</div>
        ${retryBtn}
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

async function getNextSortOrder(table, subjectId) {
    const { data } = await sb
        .from(table)
        .select('sort_order')
        .eq('subject_id', subjectId)
        .order('sort_order', { ascending: false })
        .limit(1);

    const maxOrder = (data && data[0] && typeof data[0].sort_order === 'number') ? data[0].sort_order : 0;
    return maxOrder + 10;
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
    const nextOrder = await getNextSortOrder('banks', subjectId);

    const { error: dbError } = await sb.from('banks').insert([
        {
            subject_id: subjectId,
            bank_type: bankType,
            title: title,
            pdf_url: publicUrlData.publicUrl,
            sort_order: nextOrder
        }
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

    const nextOrder = await getNextSortOrder('exams', subjectId);

    const { error } = await sb.from('exams').insert([
        {
            subject_id: subjectId,
            title: title,
            questions: parsedQuestions,
            is_published: false,
            include_in_all: false,
            sort_order: nextOrder
        }
    ]);

    btn.disabled = false;
    btn.textContent = 'حفظ ونشر الامتحان';

    if (error) {
        alert('خطأ أثناء حفظ الامتحان: ' + error.message);
    } else {
        alert('تم حفظ الامتحان بنجاح (مغلق ومخفي عن العشوائي افتراضيًا — افتحه من تبويب إدارة المحتوى وقت ما تحب).');
        document.getElementById('admin-exam-title').value = '';
        document.getElementById('admin-exam-json').value = '';
        loadAdminItems();
    }
}

async function toggleExamFlag(examId, field, newValue) {
    const { error } = await sb.from('exams').update({ [field]: newValue }).eq('id', examId);
    if (error) {
        alert('تعذر تحديث حالة الامتحان: ' + error.message);
        return;
    }
    loadAdminItems();
}

// --- تعديل اسم أي بنك أو امتحان في المنصة بالكامل ---
async function renameItem(table, id, currentTitle) {
    const nextTitle = prompt('اكتب الاسم الجديد:', currentTitle || '');
    if (nextTitle === null) return;

    const cleanTitle = nextTitle.trim();
    if (!cleanTitle || cleanTitle === currentTitle) return;

    const { error } = await sb
        .from(table)
        .update({ title: cleanTitle })
        .eq('id', id);

    if (error) {
        alert('تعذر تعديل الاسم: ' + error.message);
        return;
    }

    if (table === 'exams') {
        currentAdminExams = currentAdminExams.map(ex =>
            ex.id === id ? { ...ex, title: cleanTitle } : ex
        );
    } else if (table === 'banks') {
        currentAdminBanks = currentAdminBanks.map(b =>
            b.id === id ? { ...b, title: cleanTitle } : b
        );
    }

    renderAdminLists();

    if (currentSubject) {
        await loadSubjectData(currentSubject.id);
    }
}

// --- إعادة ترتيب العناصر (↑ / ↓) مع مزامنة sort_order ---
async function moveAdminItem(table, index, direction) {
    if (isReorderingAdmin) return;
    const list = table === 'banks' ? currentAdminBanks : currentAdminExams;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const current = list[index];
    const target = list[targetIndex];

    const prevList = list.map(x => ({ ...x }));
    const nextList = list.map(x => ({ ...x }));

    // توحيد أرقام الترتيب لو كانت متساوية أو صفرية
    nextList.forEach((item, i) => {
        item.sort_order = (i + 1) * 10;
    });

    const tempOrder = nextList[index].sort_order;
    nextList[index].sort_order = nextList[targetIndex].sort_order;
    nextList[targetIndex].sort_order = tempOrder;

    const swapped = nextList[index];
    nextList[index] = nextList[targetIndex];
    nextList[targetIndex] = swapped;

    if (table === 'banks') currentAdminBanks = nextList;
    else currentAdminExams = nextList;
    renderAdminLists();

    isReorderingAdmin = true;
    let saveError = null;

    // محاولة استخدام RPC أولاً، ثم التحديث المباشر كخيار احتياطي
    const { error: rpcError } = await sb.rpc('swap_sort_order', {
        p_table: table,
        p_id_a: current.id,
        p_id_b: target.id
    });

    if (rpcError) {
        const updates = await Promise.all(
            nextList.map(item =>
                sb.from(table).update({ sort_order: item.sort_order }).eq('id', item.id)
            )
        );
        const failed = updates.find(r => r.error);
        if (failed) saveError = failed.error;
    }

    isReorderingAdmin = false;

    if (saveError) {
        alert('تعذر حفظ الترتيب الجديد: ' + saveError.message);
        if (table === 'banks') currentAdminBanks = prevList;
        else currentAdminExams = prevList;
        renderAdminLists();
    } else {
        await loadAdminItems();
    }
}

function renderAdminLists() {
    const list = document.getElementById('admin-items-list');
    if (!list) return;

    let html = '';

    if (currentAdminReports && currentAdminReports.length > 0) {
        html += `<h4 style="margin:10px 0; color:var(--danger);">⚠️ بلاغات الأسئلة (${currentAdminReports.length})</h4>`;
        currentAdminReports.forEach(r => {
            html += `
                <div class="item-row" style="border-inline-start-color: var(--danger);">
                    <span style="direction:ltr; text-align:left;">
                        <strong>${r.exam_title || ''}</strong><br>
                        <small style="color:var(--text-muted);">${r.question_text || ''}</small><br>
                        <strong style="color:var(--danger);">الملاحظة:</strong> ${r.note || ''}
                    </span>
                    <button class="btn-danger" onclick="deleteItem('question_reports', ${r.id})">تمت المراجعة (حذف)</button>
                </div>
            `;
        });
    }

    if (currentAdminBanks.length > 0) {
        html += `<h4 style="margin:12px 0 6px;">📚 البنوك والملفات (${currentAdminBanks.length})</h4>`;
        currentAdminBanks.forEach((b, idx) => {
            const badge = b.bank_type === 'solved'
                ? '<span class="badge-solved">محلول</span>'
                : (b.bank_type === 'notes'
                    ? '<span class="badge-unsolved" style="color:var(--primary);">كتاب/ملخص</span>'
                    : '<span class="badge-unsolved">غير محلول</span>');
            html += `
                <div class="item-row">
                    <span>${b.bank_type === 'notes' ? '📚' : '📄'} ${badge} ${b.title}</span>
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                        <button class="btn-outline" ${idx === 0 ? 'disabled' : ''} onclick="moveAdminItem('banks', ${idx}, 'up')">↑</button>
                        <button class="btn-outline" ${idx === currentAdminBanks.length - 1 ? 'disabled' : ''} onclick="moveAdminItem('banks', ${idx}, 'down')">↓</button>
                        <button class="btn-outline" onclick='renameItem("banks", ${b.id}, ${JSON.stringify(b.title)})'>✏️ تعديل الاسم</button>
                        <button class="btn-danger" onclick="deleteItem('banks', ${b.id})">حذف</button>
                    </div>
                </div>
            `;
        });
    }

    if (currentAdminExams.length > 0) {
        html += `<h4 style="margin:14px 0 6px;">📝 الامتحانات التفاعلية (${currentAdminExams.length})</h4>`;
        currentAdminExams.forEach((e, idx) => {
            const isPub = e.is_published !== false;
            const inAll = e.include_in_all !== false;
            const pubBadge = isPub
                ? '<span class="badge-solved">🔓 مفتوح</span>'
                : '<span class="badge-unsolved" style="color:var(--danger);">🔒 مغلق</span>';
            const allBadge = inAll
                ? '<span class="badge-solved">🎲 ظاهر في العشوائي</span>'
                : '<span class="badge-unsolved">🚫 مخفي عن العشوائي</span>';

            html += `
                <div class="item-row">
                    <span>📝 ${pubBadge} ${allBadge} <strong>${e.title}</strong> (${e.questions ? e.questions.length : 0} سؤال)</span>
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                        <button class="btn-outline" ${idx === 0 ? 'disabled' : ''} onclick="moveAdminItem('exams', ${idx}, 'up')">↑</button>
                        <button class="btn-outline" ${idx === currentAdminExams.length - 1 ? 'disabled' : ''} onclick="moveAdminItem('exams', ${idx}, 'down')">↓</button>
                        <button class="btn-outline" onclick='renameItem("exams", ${e.id}, ${JSON.stringify(e.title)})'>✏️ تعديل الاسم</button>
                        <button class="btn-outline" onclick="toggleExamFlag(${e.id}, 'is_published', ${!isPub})">${isPub ? '🔒 قفل الامتحان' : '🔓 فتح الامتحان'}</button>
                        <button class="btn-outline" onclick="toggleExamFlag(${e.id}, 'include_in_all', ${!inAll})">${inAll ? '🚫 إخفاء من العشوائي' : '🎲 إظهار في العشوائي'}</button>
                        <button class="btn-danger" onclick="deleteItem('exams', ${e.id})">حذف</button>
                    </div>
                </div>
            `;
        });
    }

    list.innerHTML = html || '<p>لا يوجد محتوى مضاف لهذه المادة بعد.</p>';
}

let currentAdminReports = [];

async function loadAdminItems() {
    const subjectId = document.getElementById('admin-manage-subject').value;
    const list = document.getElementById('admin-items-list');
    list.innerHTML = 'جاري التحميل...';

    const [{ data: reports }, { data: banks }, { data: exams }] = await Promise.all([
        sb.from('question_reports').select('*').order('created_at', { ascending: false }),
        sb.from('banks').select('*').eq('subject_id', subjectId).order('sort_order', { ascending: true }).order('id', { ascending: true }),
        sb.from('exams').select('*').eq('subject_id', subjectId).order('sort_order', { ascending: true }).order('id', { ascending: true })
    ]);

    currentAdminReports = reports || [];
    currentAdminBanks = banks || [];
    currentAdminExams = exams || [];
    renderAdminLists();
}

async function deleteItem(table, id) {
    if (!confirm('هل أنت متأكد من حذف هذا العنصر نهائياً؟')) return;
    await sb.from(table).delete().eq('id', id);
    loadAdminItems();
}
