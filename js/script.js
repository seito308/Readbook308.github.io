pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';

let pageFlip = null;
let scale = 1;
let translateX = 0;
let translateY = 0;
let isDragging = false;
let startX, startY;

const zoomViewport = document.getElementById('zoom-viewport');
const bookContainer = document.getElementById('book-container');
const flipBookElement = document.getElementById("myFlipBook");

document.getElementById('pdf-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    document.getElementById('page-info').innerText = "กำลังเปิดไฟล์...";
    resetZoom();

    const fileReader = new FileReader();
    fileReader.onload = async function() {
        const typedarray = new Uint8Array(this.result);
        // ใช้ Task ในการโหลด PDF โดยไม่บล็อก UI
        const loadingTask = pdfjsLib.getDocument(typedarray);
        const pdf = await loadingTask.promise;
        await fastRenderFlipBook(pdf);
    };
    fileReader.readAsArrayBuffer(file);
});

async function fastRenderFlipBook(pdf) {
    const container = document.getElementById('myFlipBook');
    container.innerHTML = '';
    if (pageFlip) pageFlip.destroy();

    const totalPages = pdf.numPages;
    const pagesArray = [];

    // --- STEP 1: สร้างโครงสร้างหน้าเปล่าๆ ทันที (เพื่อให้ PageFlip เริ่มทำงานได้เลย) ---
    for (let i = 1; i <= totalPages; i++) {
        const pageDiv = document.createElement('div');
        pageDiv.className = 'page';
        pageDiv.innerHTML = `<div class="loading-placeholder">กำลังโหลดหน้า ${i}...</div>`;
        container.appendChild(pageDiv);
        pagesArray.push(pageDiv);
    }

    // เริ่มต้นระบบ Flip ทันทีแม้ยังวาดรูปไม่เสร็จ
    initPageFlip();
    bookContainer.style.visibility = 'visible';
    document.getElementById('page-info').innerText = `กำลังโหลดทั้งหมด ${totalPages} หน้า...`;

    // --- STEP 2: ทยอย Render ทีละหน้าแบบ Background (หรือจะทำเฉพาะหน้าที่เห็นก็ได้) ---
    // ใช้ Queue เพื่อไม่ให้เครื่องค้าง
    for (let i = 1; i <= totalPages; i++) {
        renderPageToCanvas(pdf, i, pagesArray[i - 1]);
        
        // อัปเดตสถานะหน้าแรกๆ ให้ผู้ใช้เห็นก่อน
        if(i === 2 || i === totalPages) {
             document.getElementById('page-info').innerText = `พร้อมอ่าน (กำลังประมวลผลพื้นหลัง...)`;
        }
    }
}

async function renderPageToCanvas(pdf, pageNum, containerDiv) {
    const page = await pdf.getPage(pageNum);
    
    // ลด Scale ลงมาที่ 1.5 สำหรับหน้าปกติ (ประหยัด RAM และโหลดไวขึ้น)
    // ถ้า Zoom ค่อยไปสั่ง Render ใหม่ที่ละเอียดกว่าเดิม (Optional)
    const viewport = page.getViewport({ scale: 1.5 });
    
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;

    await page.render({ canvasContext: context, viewport: viewport }).promise;

    // เมื่อวาดเสร็จ ค่อยเอามาแทนที่ Loading placeholder
    containerDiv.innerHTML = ''; 
    containerDiv.appendChild(canvas);
}

// ลบฟังก์ชัน initPageFlip ของเก่าออกให้หมด แล้วใช้ตัวนี้แทนนะครับ
function initPageFlip() {
    pageFlip = new St.PageFlip(flipBookElement, {
        width: 600,
        height: 800,
        size: "stretch",
        showCover: true,
        usePortrait: false,
        drawShadow: true,
        flippingTime: 800
    });
    
    pageFlip.loadFromHTML(document.querySelectorAll(".page"));

    // --- ดักจับ Event เมื่อเปิดหนังสือสำเร็จ ---
    // console.log("ตั้งค่าระบบพลิกหน้าเสร็จเรียบร้อย!"); 

    // --- เพิ่ม Event อัปเดตเลขหน้าและเล่นเสียง ---
    pageFlip.on('flip', (e) => {
        // อัปเดตเลขหน้าปัจจุบัน
        pageInput.value = e.data + 1;
        
        // console.log("เปลี่ยนหน้าแล้ว! สถานะปุ่มเสียงคือ:", isSoundEnabled);
        
        // เล่นเสียงถ้าเปิดใช้งานอยู่
        if (isSoundEnabled) {
            // console.log("กำลังสั่งให้เสียงเล่น...");
            flipSound.volume = 1.0; 
            flipSound.currentTime = 0;
            
            flipSound.play().then(() => {
                // console.log("เสียงถูกเล่นออกไปแล้ว");
            }).catch(err => {
                // console.error("ติดปัญหาการเล่นเสียง:", err);
            });
        }
    });
}

// --- 2. ระบบ Zoom (Mouse Wheel) ---
zoomViewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const ZOOM_SPEED = 0.001;
    const MAX_SCALE = 4;
    const MIN_SCALE = 1;

    let delta = -e.deltaY * ZOOM_SPEED;
    let newScale = scale + delta;
    newScale = Math.min(Math.max(MIN_SCALE, newScale), MAX_SCALE);

    if (newScale !== scale) {
        // คำนวณหาจุดเมาส์เพื่อซูมเข้าหาจุดนั้น
        const rect = zoomViewport.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        // ปรับตำแหน่ง X, Y เพื่อให้ซูมลงที่จุด Cursor
        translateX -= (mouseX - translateX) * (newScale / scale - 1);
        translateY -= (mouseY - translateY) * (newScale / scale - 1);

        scale = newScale;
        updateTransform();
    }
}, { passive: false });

// --- 3. ระบบลาก (Pan) ---
zoomViewport.addEventListener('mousedown', (e) => {
    if (scale > 1) {
        isDragging = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
        zoomViewport.style.cursor = 'grabbing';
    }
});

window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    
    translateX = e.clientX - startX;
    translateY = e.clientY - startY;
    updateTransform();
});

window.addEventListener('mouseup', () => {
    isDragging = false;
    zoomViewport.style.cursor = scale > 1 ? 'grab' : 'default';
});

// --- 4. ฟังก์ชันอัปเดตการแสดงผล ---
function updateTransform() {
    // ใช้ transform-origin เป็น 0 0 เพื่อความแม่นยำในการคำนวณ translateX/Y
    bookContainer.style.transformOrigin = "0 0";
    bookContainer.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;

    // ล็อกการเปิดหน้าถ้า scale > 1
    if (scale > 1.05) {
        flipBookElement.style.pointerEvents = "none";
    } else {
        flipBookElement.style.pointerEvents = "auto";
        // ดึงกลับมาตรงกลางถ้า scale เป็น 1 (Reset position)
        if (scale <= 1) {
             resetZoom();
        }
    }
}

function resetZoom() {
    scale = 1;
    translateX = 0;
    translateY = 0;
    bookContainer.style.transform = `none`;
    flipBookElement.style.pointerEvents = "auto";
}

// --- เพิ่มตัวแปรอ้างอิง DOM ---
const pageInput = document.getElementById('page-number-input');
const goToBtn = document.getElementById('go-to-page');
const totalPagesSpan = document.getElementById('total-pages');

// --- เพิ่ม Event สำหรับปุ่ม "ไปที่หน้า" ---
goToBtn.addEventListener('click', () => {
    const pageNum = parseInt(pageInput.value) - 1; // PageFlip ใช้ Index เริ่มที่ 0
    if (pageFlip && pageNum >= 0 && pageNum < pageFlip.getPageCount()) {
        pageFlip.flip(pageNum);
    } else {
        alert("ไม่พบหน้านี้");
    }
});

// แก้ไขฟังก์ชัน fastRenderFlipBook เพื่อแสดงจำนวนหน้าทั้งหมด
async function fastRenderFlipBook(pdf) {
    const container = document.getElementById('myFlipBook');
    container.innerHTML = '';
    if (pageFlip) pageFlip.destroy();

    const totalPages = pdf.numPages;
    totalPagesSpan.innerText = totalPages; // แสดงจำนวนหน้าทั้งหมดใน UI
    pageInput.max = totalPages;            // ตั้งค่า max ให้ input
    
    const pagesArray = [];

    for (let i = 1; i <= totalPages; i++) {
        const pageDiv = document.createElement('div');
        pageDiv.className = 'page';
        pageDiv.innerHTML = `<div class="loading-placeholder">กำลังโหลดหน้า ${i}...</div>`;
        container.appendChild(pageDiv);
        pagesArray.push(pageDiv);
    }

    initPageFlip();
    bookContainer.style.visibility = 'visible';
    document.getElementById('page-info').innerText = `กำลังโหลดทั้งหมด ${totalPages} หน้า...`;

    for (let i = 1; i <= totalPages; i++) {
        renderPageToCanvas(pdf, i, pagesArray[i - 1]);
    }
}

// --- ระบบ ซ่อน/แสดง Controls ---
const toggleBtn = document.getElementById('toggle-controls-btn');
const controlsPanel = document.getElementById('controls-panel'); // เปลี่ยนให้ใช้ ID เพื่อความชัวร์

toggleBtn.addEventListener('click', () => {
    // สลับคลาส hidden
    controlsPanel.classList.toggle('hidden');
    
    // ตรวจสอบว่าตอนนี้ซ่อนหรือแสดงอยู่ เพื่อเปลี่ยนข้อความและสีปุ่ม
    if (controlsPanel.classList.contains('hidden')) {
        toggleBtn.innerText = 'แสดงเมนู';
        toggleBtn.style.backgroundColor = '#2ecc71'; // เปลี่ยนเป็นสีเขียว
    } else {
        toggleBtn.innerText = 'ซ่อนเมนู';
        toggleBtn.style.backgroundColor = '#e74c3c'; // กลับเป็นสีแดง
    }
});

// --- ระบบเสียงพลิกหน้า ---
// ผมใส่ลิงก์เสียงตัวอย่างชั่วคราวไว้ คุณสามารถเปลี่ยนเป็นไฟล์เสียงของคุณเองได้ เช่น 'sounds/page-flip.mp3'
const flipSound = new Audio('sound/book.mp3'); 
let isSoundEnabled = true; // ค่าเริ่มต้นให้เปิดเสียง

const toggleSoundBtn = document.getElementById('toggle-sound-btn');

toggleSoundBtn.addEventListener('click', () => {
    isSoundEnabled = !isSoundEnabled; // สลับสถานะเปิด/ปิด
    
    if (isSoundEnabled) {
        toggleSoundBtn.innerText = '🔊 เปิดเสียง';
        toggleSoundBtn.style.backgroundColor = '#f39c12'; // สีส้ม
    } else {
        toggleSoundBtn.innerText = '🔇 ปิดเสียง';
        toggleSoundBtn.style.backgroundColor = '#95a5a6'; // สีเทา
    }
});