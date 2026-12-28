import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, getDocs, addDoc, deleteDoc, collection, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "cakraproject.cp23@gmail.com";
const CLOUDINARY_CLOUD_NAME = "qrs0tw15";
const CLOUDINARY_UPLOAD_PRESET = "ml_default";

const firebaseConfig = {
  apiKey: "AIzaSyBVYeguykcoqEyePluCzjbMxqxJkoLAuMk",
  authDomain: "morning-shoot.firebaseapp.com",
  projectId: "morning-shoot",
  storageBucket: "morning-shoot.firebasestorage.app",
  messagingSenderId: "725711689904",
  appId: "1:725711689904:web:3728658bbfc9542d414375",
  measurementId: "G-9BFXZSTTMB"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let selectedRole = "rider";
let isRegister = false;
let currentUser = null;
let allAlbumsCache = [];
let allUsersCache = {};
let pendingAvatarBase64 = "";
let openFolderIds = new Set();

// THEME HANDLER
window.setTheme = (theme) => {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("ms_theme", theme);
  document.querySelectorAll(".theme-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.setTheme === theme);
  });
};
const savedTheme = localStorage.getItem("ms_theme") || "racing";
window.setTheme(savedTheme);

// TAB NAVIGATION
window.switchTab = (tab) => {
  document.getElementById("tabCatalog").classList.toggle("hidden", tab !== "catalog");
  document.getElementById("tabFgList").classList.toggle("hidden", tab !== "fglist");
  document.getElementById("tabAccount").classList.toggle("hidden", tab !== "account");

  document.getElementById("navCatalog").classList.toggle("active", tab === "catalog");
  document.getElementById("navFgList").classList.toggle("active", tab === "fglist");
  document.getElementById("navAccount").classList.toggle("active", tab === "account");

  if (tab === "fglist") renderFgDirectory();
};

// AUTH ROLE & MODE TOGGLE
window.selectRole = (role) => {
  selectedRole = role;
  document.getElementById("roleRiderBtn").classList.toggle("active", role === "rider");
  document.getElementById("roleFgBtn").classList.toggle("active", role === "fg");
  updateAuthLabels();
};

window.toggleRegister = () => {
  isRegister = !isRegister;
  document.getElementById("registerExtra").classList.toggle("hidden", !isRegister);
  updateAuthLabels();
};

function updateAuthLabels() {
  const isFg = selectedRole === "fg";
  document.getElementById("fgOnlyRegister").classList.toggle("hidden", !(isRegister && isFg));
  document.getElementById("nameLabel").innerText = isFg ? "Nama Brand / Fotografer" : "Nama Panggilan / Rider";
  document.getElementById("authHeading").innerText = (isRegister ? "Daftar Akun " : "Masuk sebagai ") + (isFg ? "Fotografer (FG)" : "Riders");
  document.getElementById("roleHint").innerText = isFg
    ? "Akun FG memerlukan persetujuan Admin sebelum dapat mengunggah album foto."
    : "Riders dapat melihat galeri, mencari foto AI, dan langsung order foto HD ke FG.";
  document.getElementById("btnAuthSubmit").innerText = isRegister ? "Daftar Sekarang" : "Masuk Sekarang";
  document.getElementById("btnAuthToggle").innerText = isRegister ? "Sudah punya akun? Masuk di sini" : "Belum punya akun? Daftar Baru";
}

// SUBMIT LOGIN / REGISTER
window.submitAuth = async () => {
  const email = document.getElementById("authEmail").value.trim();
  const pass = document.getElementById("authPass").value.trim();
  if (!email || !pass) return alert("Email dan password wajib diisi!");

  const btn = document.getElementById("btnAuthSubmit");
  btn.disabled = true;
  btn.innerText = "Memproses...";

  try {
    if (isRegister) {
      const name = document.getElementById("regName").value.trim();
      let wa = document.getElementById("regWa").value.trim();
      const ig = document.getElementById("regIg").value.trim().replace("@", "");

      if (!name || !wa) {
        btn.disabled = false;
        updateAuthLabels();
        return alert("Nama dan Nomor WhatsApp wajib diisi!");
      }
      if (wa.startsWith("0")) wa = "62" + wa.slice(1);

      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const isAdmin = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      const finalRole = isAdmin ? "fg" : selectedRole;
      const finalStatus = isAdmin || finalRole === "rider" ? "approved" : "pending";

      await setDoc(doc(db, "users", cred.user.uid), {
        uid: cred.user.uid,
        role: finalRole,
        brand: name,
        wa: wa,
        ig: ig,
        bio: "",
        linkTitle: "",
        linkUrl: "",
        avatar: "",
        email: email,
        status: finalStatus,
        createdAt: Date.now()
      });

      alert(finalStatus === "pending"
        ? "Pendaftaran FG berhasil! Mohon tunggu persetujuan Admin (Cakra Hikari)."
        : "Selamat datang di MORNING SHOOT!");
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (err) {
    alert("Gagal: " + err.message);
  } finally {
    btn.disabled = false;
    updateAuthLabels();
  }
};

window.doLogout = () => signOut(auth);

// AUTH STATE LISTENER
onAuthStateChanged(auth, async (user) => {
  if (user) {
    document.getElementById("authCard").classList.add("hidden");
    document.getElementById("userDashboard").classList.remove("hidden");

    const snap = await getDoc(doc(db, "users", user.uid));
    let data = snap.exists() ? snap.data() : {
      uid: user.uid,
      role: user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? "fg" : "rider",
      brand: user.email.split("@")[0],
      wa: "6281313037591",
      email: user.email,
      status: "approved"
    };

    if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      let fixedWa = data.wa || "6281313037591";
      if (fixedWa.startsWith("0")) fixedWa = "62" + fixedWa.slice(1);
      data.role = "fg";
      data.status = "approved";
      data.wa = fixedWa;
      await setDoc(doc(db, "users", user.uid), data, { merge: true });
    }

    currentUser = { uid: user.uid, ...data };
    renderDashboard();
  } else {
    currentUser = null;
    document.getElementById("authCard").classList.remove("hidden");
    document.getElementById("userDashboard").classList.add("hidden");
  }
});

function renderDashboard() {
  const isAdmin = currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const isFg = currentUser.role === "fg";
  const isApproved = currentUser.status === "approved";

  document.getElementById("myDisplayName").innerText = currentUser.brand || "Pengguna";
  document.getElementById("myEmailText").innerText = currentUser.email;
  document.getElementById("myAvatar").src = currentUser.avatar || "app-icon.png";

  const roleBadge = document.getElementById("myRoleBadge");
  roleBadge.innerText = isAdmin ? "👑 SUPER ADMIN & FG" : (isFg ? "📷 FOTOGRAFER (FG)" : "🏍️ RIDERS");

  const statusBadge = document.getElementById("myStatusBadge");
  statusBadge.innerText = isApproved ? "AKTIF / APPROVED" : "PENDING APPROVAL";
  statusBadge.className = isApproved ? "badge-approved" : "badge-pending";

  document.getElementById("riderInfoBox").classList.toggle("hidden", isFg);
  document.getElementById("fgPendingBox").classList.toggle("hidden", !(isFg && !isApproved));
  document.getElementById("btnOpenEditProfile").classList.toggle("hidden", !(isFg && isApproved));
  document.getElementById("fgUploadBox").classList.toggle("hidden", !(isFg && isApproved));
  document.getElementById("superAdminPanel").classList.toggle("hidden", !isAdmin);

  if (isFg && isApproved) {
    document.getElementById("editBrand").value = currentUser.brand || "";
    document.getElementById("editWa").value = currentUser.wa || "";
    document.getElementById("editIg").value = currentUser.ig || "";
    document.getElementById("editBio").value = currentUser.bio || "";
    document.getElementById("editLinkTitle").value = currentUser.linkTitle || "";
    document.getElementById("editLinkUrl").value = currentUser.linkUrl || "";
  }

  if (isAdmin) loadAdminFgUsers();
}

// PROFILE EDITOR & AVATAR COMPRESSION
window.toggleProfileEditor = () => {
  document.getElementById("fgProfileEditor").classList.toggle("hidden");
};

window.previewNewAvatar = (event) => {
  const file = event.target.files[0];
  if (!file) return;
  compressImageToBase64(file, 200, 0.75).then(base64 => {
    pendingAvatarBase64 = base64;
    document.getElementById("myAvatar").src = base64;
  });
};

window.saveFgProfile = async () => {
  const brand = document.getElementById("editBrand").value.trim();
  let wa = document.getElementById("editWa").value.trim();
  const ig = document.getElementById("editIg").value.trim().replace("@", "");
  const bio = document.getElementById("editBio").value.trim();
  const linkTitle = document.getElementById("editLinkTitle").value.trim();
  const linkUrl = document.getElementById("editLinkUrl").value.trim();

  if (!brand || !wa) return alert("Nama Brand dan Nomor WA wajib diisi!");
  if (wa.startsWith("0")) wa = "62" + wa.slice(1);

  const updated = {
    brand,
    wa,
    ig,
    bio,
    linkTitle,
    linkUrl,
    avatar: pendingAvatarBase64 || currentUser.avatar || ""
  };

  try {
    await setDoc(doc(db, "users", currentUser.uid), updated, { merge: true });
    currentUser = { ...currentUser, ...updated };
    pendingAvatarBase64 = "";
    renderDashboard();
    document.getElementById("fgProfileEditor").classList.add("hidden");
    await loadAllUsers();
    renderAlbums();
    alert("Profil berhasil diperbarui!");
  } catch (err) {
    alert("Gagal menyimpan profil: " + err.message);
  }
};

// AUTO COMPRESS ANY FILE (EVEN > 2MB) TO LIGHTWEIGHT PREVIEW WITHOUT WEB WATERMARK
function compressImageToBase64(file, maxWidth = 800, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);

        let result = canvas.toDataURL("image/jpeg", quality);
        if (result.length > 130000) {
          result = canvas.toDataURL("image/jpeg", 0.45);
        }
        resolve(result);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadToCloudinaryOrFallback(base64Data) {
  try {
    const formData = new FormData();
    formData.append("file", base64Data);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: formData
    });
    if (res.ok) {
      const json = await res.json();
      if (json.secure_url) return json.secure_url;
    }
  } catch (e) {
    // Fallback otomatis ke data terkompresi
  }
  return base64Data;
}

// LOCAL AI SCANNER: DOMINANT COLOR + OCR PLAT NOMOR
function detectDominantColor(base64Data) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 40;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, 40, 40);
      const data = ctx.getImageData(10, 10, 20, 20).data;
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
      }
      r = Math.round(r / count);
      g = Math.round(g / count);
      b = Math.round(b / count);

      if (r > 180 && g > 180 && b > 180) return resolve("Putih Silver");
      if (r < 65 && g < 65 && b < 65) return resolve("Hitam Gelap");
      if (r > g + 45 && r > b + 45) return resolve("Merah Oranye");
      if (g > r + 35 && g > b + 35) return resolve("Hijau");
      if (b > r + 35 && b > g + 35) return resolve("Biru");
      if (r > 170 && g > 150 && b < 90) return resolve("Kuning Emas");
      resolve("Abu-abu / Netral");
    };
    img.onerror = () => resolve("");
    img.src = base64Data;
  });
}

async function extractPlateOcr(base64Data) {
  try {
    if (!window.Tesseract) return "";
    const result = await window.Tesseract.recognize(base64Data, "eng");
    const raw = (result.data.text || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ");
    const matches = raw.match(/\b[A-Z]{1,2}\s*\d{1,4}\s*[A-Z]{0,3}\b/g);
    return matches ? matches.slice(0, 2).join(", ") : "";
  } catch (e) {
    return "";
  }
}

// HELPER: FORMAT JAM & HITUNG SLOT JAM PER PART
function parseTimeToMinutes(timeStr) {
  const [h, m] = (timeStr || "07:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatMinutesToTime(totalMins) {
  const h = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  return `${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
}

function getPartTimeSlotLabel(startStr, endStr, partIndex, totalParts) {
  const startM = parseTimeToMinutes(startStr);
  const endM = parseTimeToMinutes(endStr);
  if (totalParts <= 1 || endM <= startM) {
    return `${startStr.replace(":", ".")} - ${endStr.replace(":", ".")} WIB`;
  }
  const duration = endM - startM;
  const slotStart = Math.round(startM + (duration * partIndex) / totalParts);
  const slotEnd = Math.round(startM + (duration * (partIndex + 1)) / totalParts);
  return `${formatMinutesToTime(slotStart)} - ${formatMinutesToTime(slotEnd)} WIB`;
}

// UPLOAD UNLIMITED PHOTOS -> AUTO SPLIT INTO COLLAPSIBLE PART FOLDERS WITH TIME RANGES
window.uploadAlbumPhotos = async () => {
  const title = document.getElementById("albumTitle").value.trim();
  const dateVal = document.getElementById("albumDate").value;
  const startTime = document.getElementById("albumStartTime").value;
  const endTime = document.getElementById("albumEndTime").value;
  const price = parseInt(document.getElementById("albumPrice").value, 10) || 20000;
  const sessionTags = document.getElementById("albumTags").value.trim();
  const files = document.getElementById("albumPhotosInput").files;

  if (!title || !dateVal || !startTime || !endTime) {
    return alert("Judul sesi, tanggal, jam mulai, dan jam selesai wajib diisi!");
  }
  if (price < 20000) {
    return alert("Harga tebus foto Full HD minimal Rp 20.000!");
  }
  if (!files || files.length === 0) {
    return alert("Pilih minimal 1 foto preview untuk diunggah!");
  }

  const btn = document.getElementById("btnPublishAlbum");
  const progBox = document.getElementById("uploadProgressBox");
  const progText = document.getElementById("uploadStatusText");
  const progFill = document.getElementById("uploadProgressFill");

  btn.disabled = true;
  progBox.classList.remove("hidden");

  try {
    // Urutkan file berdasarkan waktu pengambilan (lastModified) agar pembagian jam akurat
    const sortedFiles = Array.from(files).sort((a, b) => (a.lastModified || 0) - (b.lastModified || 0));
    const total = sortedFiles.length;

    // Bagi menjadi part rapi (maksimal 12 foto atau ~600KB per part agar folder ringkas & anti-scroll panjang)
    const PHOTOS_PER_PART = 12;
    const totalEstimatedParts = Math.max(1, Math.ceil(total / PHOTOS_PER_PART));

    const processedAll = [];
    for (let i = 0; i < total; i++) {
      const file = sortedFiles[i];
      const pct = Math.round(((i + 0.5) / total) * 85);
      progFill.style.width = pct + "%";
      progText.innerText = `Kompres & Scan AI foto ${i + 1} dari ${total}...`;

      const compressed = await compressImageToBase64(file, 800, 0.65);
      const imageUrl = await uploadToCloudinaryOrFallback(compressed);
      const colorTag = await detectDominantColor(compressed);
      const plateText = await extractPlateOcr(compressed);

      const cleanCode = file.name.replace(/\.[^/.]+$/, "");
      processedAll.push({
        code: cleanCode || `FOTO_${i + 1}`,
        url: imageUrl,
        aiColor: colorTag,
        aiPlate: plateText,
        aiSearchText: `${cleanCode} ${colorTag} ${plateText} ${sessionTags}`.toLowerCase()
      });
    }

    // Kelompokkan ke dalam Part berdasarkan jumlah & batas ukuran Firestore
    const parts = [];
    let currentPart = [];
    let currentBytes = 0;
    const MAX_BYTES_PER_DOC = 650000;

    for (const item of processedAll) {
      const itemSize = JSON.stringify(item).length;
      if (currentPart.length > 0 && (currentPart.length >= PHOTOS_PER_PART || (currentBytes + itemSize) > MAX_BYTES_PER_DOC)) {
        parts.push(currentPart);
        currentPart = [];
        currentBytes = 0;
      }
      currentPart.push(item);
      currentBytes += itemSize;
    }
    if (currentPart.length > 0) parts.push(currentPart);

    const sessionGroupId = `SESI_${Date.now()}`;
    const finalPartCount = parts.length;

    for (let pIdx = 0; pIdx < finalPartCount; pIdx++) {
      const pct = 85 + Math.round(((pIdx + 1) / finalPartCount) * 15);
      progFill.style.width = pct + "%";
      progText.innerText = `Menyimpan Folder Part ${pIdx + 1} dari ${finalPartCount}...`;

      const timeRangeLabel = getPartTimeSlotLabel(startTime, endTime, pIdx, finalPartCount);
      const partLabel = `Part ${pIdx + 1} (${timeRangeLabel})`;

      await addDoc(collection(db, "albums"), {
        sessionGroupId,
        partNumber: pIdx + 1,
        totalParts: finalPartCount,
        partLabel,
        timeRangeLabel,
        fgUid: currentUser.uid,
        fgBrand: currentUser.brand,
        fgWa: currentUser.wa,
        fgIg: currentUser.ig || "",
        title,
        date: dateVal,
        startTime,
        endTime,
        price,
        sessionTags,
        photos: parts[pIdx],
        createdAt: Date.now() + pIdx
      });
    }

    alert(`Berhasil mengunggah ${total} foto dan otomatis tersusun rapi menjadi ${finalPartCount} folder Part jam!`);
    document.getElementById("albumTitle").value = "";
    document.getElementById("albumTags").value = "";
    document.getElementById("albumPhotosInput").value = "";
    progBox.classList.add("hidden");
    await loadAlbums();
    switchTab("catalog");
  } catch (err) {
    alert("Gagal mengunggah album: " + err.message);
  } finally {
    btn.disabled = false;
  }
};

// LOAD USERS & ALBUMS
async function loadAllUsers() {
  const snap = await getDocs(collection(db, "users"));
  allUsersCache = {};
  snap.forEach(d => {
    allUsersCache[d.id] = { uid: d.id, ...d.data() };
  });
}

async function loadAlbums() {
  const q = query(collection(db, "albums"), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  allAlbumsCache = [];
  snap.forEach(d => {
    allAlbumsCache.push({ id: d.id, ...d.data() });
  });
  renderAlbums();
}

window.filterAlbums = () => renderAlbums();

window.togglePartFolder = (folderId) => {
  if (openFolderIds.has(folderId)) {
    openFolderIds.delete(folderId);
  } else {
    openFolderIds.add(folderId);
  }
  renderAlbums();
};

function renderAlbums() {
  const feedEl = document.getElementById("albumsFeed");
  const aiQ = document.getElementById("searchAiInput").value.trim().toLowerCase();
  const dateQ = document.getElementById("searchDateInput").value.trim().toLowerCase();
  const fgQ = document.getElementById("searchFgInput").value.trim().toLowerCase();

  // Kelompokkan album berdasarkan sesi (sessionGroupId) agar tampil dalam 1 kartu rapi berisi folder-folder Part Jam
  const sessionsMap = new Map();

  allAlbumsCache.forEach(album => {
    const fgProfile = allUsersCache[album.fgUid] || {};
    const fgName = fgProfile.brand || album.fgBrand || "Fotografer";
    const fgAvatar = fgProfile.avatar || "app-icon.png";

    const matchDate = !dateQ || `${album.date} ${album.title} ${album.partLabel || ""}`.toLowerCase().includes(dateQ);
    const matchFg = !fgQ || fgName.toLowerCase().includes(fgQ);
    if (!matchDate || !matchFg) return;

    let matchingPhotos = album.photos || [];
    if (aiQ) {
      matchingPhotos = matchingPhotos.filter(p =>
        (p.aiSearchText || "").includes(aiQ) ||
        `${album.title} ${album.sessionTags || ""} ${album.partLabel || ""}`.toLowerCase().includes(aiQ)
      );
    }
    if (matchingPhotos.length === 0) return;

    const groupKey = album.sessionGroupId || album.id;
    if (!sessionsMap.has(groupKey)) {
      sessionsMap.set(groupKey, {
        groupKey,
        fgUid: album.fgUid,
        fgName,
        fgAvatar,
        title: album.title,
        date: album.date,
        startTime: album.startTime,
        endTime: album.endTime,
        price: album.price,
        sessionTags: album.sessionTags,
        parts: []
      });
    }
    sessionsMap.get(groupKey).parts.push({
      ...album,
      filteredPhotos: matchingPhotos
    });
  });

  if (sessionsMap.size === 0) {
    feedEl.innerHTML = `<div class="card empty-state">Tidak ada foto atau folder sesi yang cocok dengan pencarian.</div>`;
    return;
  }

  let html = "";
  sessionsMap.forEach(session => {
    // Urutkan part dari Part 1 ke Part terakhir
    session.parts.sort((a, b) => (a.partNumber || 1) - (b.partNumber || 1));
    const totalPhotosInSession = session.parts.reduce((sum, pt) => sum + pt.filteredPhotos.length, 0);

    const canDeleteSession = currentUser && (
      currentUser.uid === session.fgUid ||
      currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
    );

    const partsHtml = session.parts.map((part, pIdx) => {
      // Otomatis buka folder jika sedang mencari AI atau jika hanya ada 1 part
      const isExpanded = Boolean(aiQ) || session.parts.length === 1 || openFolderIds.has(part.id);
      const folderTitle = part.partLabel || `Part ${pIdx + 1} (${part.startTime} - ${part.endTime} WIB)`;
      const coverThumb = part.filteredPhotos[0]?.url || "app-icon.png";

      const thumbsHtml = isExpanded ? part.filteredPhotos.map((p, idx) => {
        const origIdx = (part.photos || []).indexOf(p);
        return `
          <div class="photo-thumb" onclick="openPhotoModal('${part.id}', ${origIdx >= 0 ? origIdx : idx})">
            <img src="${p.url}" alt="${p.code}" loading="lazy">
            <span class="thumb-code">${p.code}</span>
          </div>
        `;
      }).join("") : "";

      return `
        <div style="background:var(--surface-2); border:1px solid var(--border); border-radius:12px; margin-bottom:8px; overflow:hidden;">
          <div onclick="togglePartFolder('${part.id}')" style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; cursor:pointer; gap:10px;">
            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
              <img src="${coverThumb}" alt="Cover" style="width:42px; height:42px; border-radius:8px; object-fit:cover; border:1px solid var(--border); flex-shrink:0;">
              <div style="min-width:0;">
                <div style="font-weight:800; font-size:13px; color:var(--text);">📁 ${folderTitle}</div>
                <div style="font-size:11px; color:var(--muted);">${part.filteredPhotos.length} Foto Preview &bull; Tap untuk ${isExpanded ? "tutup" : "buka"}</div>
              </div>
            </div>
            <span style="font-size:12px; font-weight:800; color:var(--accent); flex-shrink:0;">${isExpanded ? "▲ Tutup" : "▼ Buka"}</span>
          </div>
          ${isExpanded ? `
            <div style="padding:0 10px 10px 10px;">
              <div class="photo-grid">${thumbsHtml}</div>
              ${canDeleteSession ? `<button type="button" class="btn btn-danger btn-sm" style="margin-top:8px;" onclick="deleteAlbum('${part.id}')">🗑️ Hapus ${folderTitle}</button>` : ""}
            </div>
          ` : ""}
        </div>
      `;
    }).join("");

    html += `
      <article class="album-card">
        <div class="album-top">
          <div class="album-fg-info" onclick="openFgProfileModal('${session.fgUid}')">
            <img src="${session.fgAvatar}" alt="${session.fgName}" class="avatar-sm">
            <div>
              <span class="album-fg-name">${session.fgName}</span>
              <span class="album-time">📅 ${session.date} &bull; ⏰ ${session.startTime} - ${session.endTime} WIB</span>
            </div>
          </div>
          <span class="price-badge">Rp ${Number(session.price).toLocaleString("id-ID")}/foto</span>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <h3 class="album-title" style="margin:0;">${session.title}</h3>
          <span style="font-size:11px; color:var(--muted); font-weight:700;">${session.parts.length} Part (${totalPhotosInSession} Foto)</span>
        </div>
        ${session.sessionTags ? `<p class="album-tags">🏷️ ${session.sessionTags}</p>` : ""}

        <div style="margin-top:10px;">${partsHtml}</div>
      </article>
    `;
  });

  feedEl.innerHTML = html;
}

window.deleteAlbum = async (albumId) => {
  if (!confirm("Yakin ingin menghapus folder part foto ini?")) return;
  await deleteDoc(doc(db, "albums", albumId));
  await loadAlbums();
};

// PHOTO LIGHTBOX MODAL
window.openPhotoModal = (albumId, photoIdx) => {
  const album = allAlbumsCache.find(a => a.id === albumId);
  if (!album || !album.photos[photoIdx]) return;
  const photo = album.photos[photoIdx];
  const fgProfile = allUsersCache[album.fgUid] || {};
  const fgName = fgProfile.brand || album.fgBrand;
  const fgWa = fgProfile.wa || album.fgWa;

  document.getElementById("modalImg").src = photo.url;
  document.getElementById("modalPhotoCode").innerText = `Kode: ${photo.code}`;
  const aiLabel = [photo.aiColor, photo.aiPlate].filter(Boolean).join(" • ") || "Terindeks AI";
  document.getElementById("modalAiTags").innerText = `AI: ${aiLabel}`;
  document.getElementById("modalAlbumTitle").innerText = `${album.title} - ${album.partLabel || album.date}`;
  document.getElementById("modalFgInfo").innerText = `Fotografer: ${fgName} • Tanggal ${album.date}`;
  document.getElementById("modalPriceText").innerText = `Harga Tebus Full HD: Rp ${Number(album.price).toLocaleString("id-ID")}`;

  const msg = encodeURIComponent(
    `Halo ${fgName}, saya ingin tebus foto Full HD dari MORNING SHOOT:\n` +
    `- Sesi: ${album.title} (${album.date})\n` +
    `- Folder: ${album.partLabel || album.startTime + " - " + album.endTime}\n` +
    `- Kode Foto: ${photo.code}\n` +
    `- Harga: Rp ${Number(album.price).toLocaleString("id-ID")}`
  );
  document.getElementById("modalWaBtn").href = `https://wa.me/${fgWa}?text=${msg}`;
  document.getElementById("photoModal").classList.remove("hidden");
};

window.closePhotoModal = () => {
  document.getElementById("photoModal").classList.add("hidden");
};

// FG DIRECTORY & FG PROFILE MODAL
function renderFgDirectory() {
  const listEl = document.getElementById("fgDirectoryList");
  const fgUsers = Object.values(allUsersCache).filter(u => u.role === "fg" && u.status === "approved");

  if (fgUsers.length === 0) {
    listEl.innerHTML = `<p class="muted">Belum ada fotografer yang terdaftar.</p>`;
    return;
  }

  listEl.innerHTML = fgUsers.map(fg => `
    <div class="fg-card">
      <div class="fg-card-left" onclick="openFgProfileModal('${fg.uid}')" style="cursor:pointer;">
        <img src="${fg.avatar || "app-icon.png"}" alt="${fg.brand}" class="avatar-md">
        <div style="min-width:0;">
          <div class="fg-card-name">${fg.brand}</div>
          <div class="fg-card-bio">${fg.bio || "Fotografer Sunmori Resmi MORNING SHOOT"}</div>
        </div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick="openFgProfileModal('${fg.uid}')">Lihat Profil</button>
    </div>
  `).join("");
}

window.openFgProfileModal = (fgUid) => {
  const fg = allUsersCache[fgUid];
  if (!fg) return;

  document.getElementById("fgModalAvatar").src = fg.avatar || "app-icon.png";
  document.getElementById("fgModalName").innerText = fg.brand;
  document.getElementById("fgModalBio").innerText = fg.bio || "Fotografer resmi komunitas MORNING SHOOT.";

  let linksHtml = `<a href="https://wa.me/${fg.wa}" target="_blank" class="btn btn-success btn-sm">💬 WhatsApp</a>`;
  if (fg.ig) {
    linksHtml += `<a href="https://instagram.com/${fg.ig}" target="_blank" class="btn btn-outline btn-sm">📸 @${fg.ig}</a>`;
  }
  if (fg.linkUrl) {
    linksHtml += `<a href="${fg.linkUrl}" target="_blank" class="btn btn-primary btn-sm">🔗 ${fg.linkTitle || "Tautan"}</a>`;
  }
  document.getElementById("fgModalLinks").innerHTML = linksHtml;

  const fgAlbums = allAlbumsCache.filter(a => a.fgUid === fgUid);
  document.getElementById("fgModalAlbums").innerHTML = fgAlbums.length
    ? fgAlbums.map(a => `
        <div style="background:var(--surface-2); border:1px solid var(--border); padding:10px; border-radius:10px; margin-bottom:8px;">
          <div style="font-weight:800; font-size:13px;">${a.title} &bull; ${a.partLabel || ""}</div>
          <div style="font-size:11px; color:var(--muted);">📅 ${a.date} &bull; ${(a.photos || []).length} Foto</div>
        </div>
      `).join("")
    : `<p class="muted">Belum ada album foto yang diunggah.</p>`;

  document.getElementById("fgProfileModal").classList.remove("hidden");
};

window.closeFgModal = () => {
  document.getElementById("fgProfileModal").classList.add("hidden");
};

// SUPER ADMIN: APPROVE / SUSPEND / DELETE FG
async function loadAdminFgUsers() {
  const container = document.getElementById("adminFgList");
  await loadAllUsers();
  const fgs = Object.values(allUsersCache).filter(u =>
    u.role === "fg" && (u.email || "").toLowerCase() !== ADMIN_EMAIL.toLowerCase()
  );

  if (fgs.length === 0) {
    container.innerHTML = `<p class="muted">Belum ada fotografer lain yang mendaftar.</p>`;
    return;
  }

  container.innerHTML = fgs.map(fg => `
    <div style="background:var(--surface-2); border:1px solid var(--border); padding:12px; border-radius:12px; margin-bottom:10px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>${fg.brand}</strong>
        <span class="${fg.status === "approved" ? "badge-approved" : "badge-pending"}">${fg.status.toUpperCase()}</span>
      </div>
      <div class="muted" style="font-size:12px; margin:4px 0;">Email: ${fg.email} | WA: ${fg.wa}</div>
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-success btn-sm" onclick="adminChangeFgStatus('${fg.uid}', 'approved')">✅ Setujui</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="adminChangeFgStatus('${fg.uid}', 'pending')">⏸️ Tangguhkan</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="adminDeleteFg('${fg.uid}')">🗑️ Hapus</button>
      </div>
    </div>
  `).join("");
}

window.adminChangeFgStatus = async (uid, status) => {
  await setDoc(doc(db, "users", uid), { status }, { merge: true });
  alert(`Status akun FG diubah menjadi: ${status.toUpperCase()}`);
  await loadAdminFgUsers();
};

window.adminDeleteFg = async (uid) => {
  if (!confirm("Hapus permanen data akun FG ini dari daftar?")) return;
  await deleteDoc(doc(db, "users", uid));
  await loadAdminFgUsers();
};

// INITIAL LOAD
(async function init() {
  await loadAllUsers();
  await loadAlbums();
})();
