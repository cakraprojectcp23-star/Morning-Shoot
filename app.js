import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, collection, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "cakraproject.cp23@gmail.com";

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

let isRegisterMode = false;
let currentUserData = null;
let allPostsCache = [];
let selectedFgUidFilter = null;
let pendingAvatarBase64 = "";
let pendingCoverBase64 = "";

// Default SVG Avatar & Auto Cover Generator
function getDefaultAvatar(name) {
  const letter = (name || "M").charAt(0).toUpperCase();
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' fill='%231e293b'/><text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' fill='%23ef4444' font-family='sans-serif' font-size='54' font-weight='bold'>${letter}</text></svg>`;
  return "data:image/svg+xml;utf8," + svg;
}

function getAutoCover(title, fgBrand) {
  const safeTitle = (title || "SUNMORI SESSION").slice(0, 28).replace(/[<>&'"]/g, "");
  const safeBrand = (fgBrand || "MORNING SHOOT").slice(0, 24).replace(/[<>&'"]/g, "");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='800' height='360'>
    <defs>
      <linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
        <stop offset='0%' stop-color='%230f172a'/>
        <stop offset='55%' stop-color='%231e1b2e'/>
        <stop offset='100%' stop-color='%237f1d1d'/>
      </linearGradient>
    </defs>
    <rect width='800' height='360' fill='url(%23g)'/>
    <circle cx='680' cy='80' r='130' fill='%23ef4444' fill-opacity='0.18'/>
    <text x='40' y='150' fill='%2394a3b8' font-family='sans-serif' font-size='22' font-weight='bold'>MORNING SHOOT GALLERY</text>
    <text x='40' y='205' fill='%23ffffff' font-family='sans-serif' font-size='38' font-weight='bold'>${safeTitle}</text>
    <text x='40' y='250' fill='%23f87171' font-family='sans-serif' font-size='24' font-weight='bold'>📷 ${safeBrand}</text>
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

// Detect Link Platform Badge
function detectPlatform(url) {
  const u = (url || "").toLowerCase();
  if (u.includes("drive.google.com")) return { icon: "🟢", label: "Google Drive" };
  if (u.includes("pixieset.com")) return { icon: "🟣", label: "Pixieset" };
  if (u.includes("photos.google.com") || u.includes("photos.app.goo.gl")) return { icon: "🔵", label: "Google Photos" };
  if (u.includes("lightroom.adobe.com")) return { icon: "🔷", label: "Adobe Lightroom" };
  if (u.includes("dropbox.com")) return { icon: "📦", label: "Dropbox" };
  return { icon: "🔗", label: "Galeri Online" };
}

// Compress Image Helper
function compressImage(file, maxWidth, quality) {
  return new Promise((resolve) => {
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
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// Theme Switcher
window.setTheme = (theme) => {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("ms_theme", theme);
  document.querySelectorAll(".theme-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.t === theme);
  });
};
setTheme(localStorage.getItem("ms_theme") || "midnight");

// Tab Navigation
window.switchTab = (tab) => {
  document.getElementById("catalogSection").classList.toggle("hidden", tab !== "catalog");
  document.getElementById("fgListSection").classList.toggle("hidden", tab !== "fglist");
  document.getElementById("fgSection").classList.toggle("hidden", tab !== "fg");

  document.getElementById("tabCatalogBtn").classList.toggle("active", tab === "catalog");
  document.getElementById("tabFgListBtn").classList.toggle("active", tab === "fglist");
  document.getElementById("tabFgBtn").classList.toggle("active", tab === "fg");

  if (tab === "fglist") loadFgDirectory();
  if (tab === "catalog") renderPosts();
};

// Toggle Register / Login
window.toggleAuthMode = () => {
  isRegisterMode = !isRegisterMode;
  document.getElementById("registerFields").classList.toggle("hidden", !isRegisterMode);
  document.getElementById("authTitle").innerText = isRegisterMode ? "Daftar Akun FG Baru" : "Login Fotografer";
  document.getElementById("authSubtitle").innerText = isRegisterMode
    ? "Akun baru memerlukan persetujuan Admin sebelum bisa mengunggah katalog."
    : "Masuk untuk mengelola profil dan unggah link preview foto.";
  document.getElementById("btnSubmitAuth").innerText = isRegisterMode ? "Daftar Sekarang" : "Masuk Sekarang";
  document.getElementById("btnToggleAuth").innerText = isRegisterMode ? "Sudah punya akun? Login di sini" : "Belum punya akun? Daftar FG Baru";
};

function formatWa(raw) {
  let clean = (raw || "").replace(/[^0-9]/g, "");
  if (clean.startsWith("0")) clean = "62" + clean.slice(1);
  return clean;
}

// Auth Handler
window.handleAuth = async () => {
  const email = document.getElementById("authEmail").value.trim();
  const pass = document.getElementById("authPass").value.trim();
  if (!email || !pass) return alert("Email dan password wajib diisi!");

  const btn = document.getElementById("btnSubmitAuth");
  const oldTxt = btn.innerText;
  btn.innerText = "Memproses...";
  btn.disabled = true;

  try {
    if (isRegisterMode) {
      const brand = document.getElementById("regBrand").value.trim();
      const wa = formatWa(document.getElementById("regWa").value.trim());
      const ig = document.getElementById("regIg").value.trim().replace(/^@/, "");
      if (!brand || !wa) {
        btn.innerText = oldTxt;
        btn.disabled = false;
        return alert("Nama Brand dan Nomor WhatsApp wajib diisi!");
      }

      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const isAdmin = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      await setDoc(doc(db, "users", cred.user.uid), {
        brand,
        wa,
        ig,
        bio: "",
        linkLabel: "",
        linkUrl: "",
        avatar: "",
        email,
        status: isAdmin ? "approved" : "pending"
      });
      alert(isAdmin ? "Akun Super Admin berhasil dibuat!" : "Pendaftaran berhasil! Tunggu persetujuan Admin.");
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (err) {
    alert("Gagal: " + err.message);
  } finally {
    btn.innerText = oldTxt;
    btn.disabled = false;
  }
};

window.logoutUser = () => signOut(auth);

// Auth State Observer
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    document.getElementById("authBox").classList.remove("hidden");
    document.getElementById("dashboardBox").classList.add("hidden");
    currentUserData = null;
    renderPosts();
    return;
  }

  document.getElementById("authBox").classList.add("hidden");
  document.getElementById("dashboardBox").classList.remove("hidden");

  const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);

  let data = snap.exists()
    ? snap.data()
    : { brand: "Morning Shoot", wa: "6281313037591", ig: "", bio: "", linkLabel: "", linkUrl: "", avatar: "", email: user.email, status: isAdmin ? "approved" : "pending" };

  // Auto-fix Admin status & WA 08->62
  const fixedWa = formatWa(data.wa);
  if ((isAdmin && data.status !== "approved") || fixedWa !== data.wa || !snap.exists()) {
    data.status = isAdmin ? "approved" : data.status;
    data.wa = fixedWa;
    await setDoc(userRef, data, { merge: true });
  }

  currentUserData = { uid: user.uid, ...data };
  updateDashboardUI();
  renderPosts();

  if (isAdmin) {
    document.getElementById("adminPanelBox").classList.remove("hidden");
    loadAllUsersForAdmin();
  } else {
    document.getElementById("adminPanelBox").classList.add("hidden");
  }
});

function updateDashboardUI() {
  if (!currentUserData) return;
  document.getElementById("dashBrandName").innerText = currentUserData.brand;
  document.getElementById("dashAvatar").src = currentUserData.avatar || getDefaultAvatar(currentUserData.brand);
  document.getElementById("dashBioPreview").innerText = currentUserData.bio || "Belum ada bio. Klik Edit Profil untuk menambahkan.";

  const badge = document.getElementById("dashStatusBadge");
  const approved = currentUserData.status === "approved";
  badge.innerText = approved ? "APPROVED" : "PENDING";
  badge.className = "badge-status " + (approved ? "approved" : "pending");

  document.getElementById("pendingNotice").classList.toggle("hidden", approved);
  document.getElementById("uploadPostBox").classList.toggle("hidden", !approved);

  // Links preview in dashboard
  let linksHtml = "";
  if (currentUserData.ig) {
    linksHtml += `<a href="https://instagram.com/${currentUserData.ig}" target="_blank" class="link-pill">📸 @${currentUserData.ig}</a>`;
  }
  if (currentUserData.linkUrl) {
    linksHtml += `<a href="${currentUserData.linkUrl}" target="_blank" class="link-pill">🔗 ${currentUserData.linkLabel || "Tautan Bio"}</a>`;
  }
  document.getElementById("dashLinksPreview").innerHTML = linksHtml;

  // Populate edit inputs
  document.getElementById("editBrand").value = currentUserData.brand || "";
  document.getElementById("editBio").value = currentUserData.bio || "";
  document.getElementById("editWa").value = currentUserData.wa || "";
  document.getElementById("editIg").value = currentUserData.ig || "";
  document.getElementById("editLinkLabel").value = currentUserData.linkLabel || "";
  document.getElementById("editLinkUrl").value = currentUserData.linkUrl || "";
  pendingAvatarBase64 = currentUserData.avatar || "";
}

// Edit Profile Toggle & Handlers
window.toggleEditProfile = () => {
  const box = document.getElementById("editProfileBox");
  box.classList.toggle("hidden");
  document.getElementById("photoPreviewWrap").classList.add("hidden");
};

window.previewProfilePhoto = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  pendingAvatarBase64 = await compressImage(file, 240, 0.75);
  document.getElementById("editPhotoPreview").src = pendingAvatarBase64;
  document.getElementById("photoPreviewWrap").classList.remove("hidden");
};

window.saveProfileChanges = async () => {
  if (!currentUserData) return;
  const brand = document.getElementById("editBrand").value.trim();
  const bio = document.getElementById("editBio").value.trim();
  const wa = formatWa(document.getElementById("editWa").value.trim());
  const ig = document.getElementById("editIg").value.trim().replace(/^@/, "");
  const linkLabel = document.getElementById("editLinkLabel").value.trim();
  const linkUrl = document.getElementById("editLinkUrl").value.trim();

  if (!brand || !wa) return alert("Nama Brand dan WhatsApp wajib diisi!");

  const btn = document.getElementById("btnSaveProfile");
  btn.innerText = "Menyimpan...";
  btn.disabled = true;

  try {
    const updated = { brand, bio, wa, ig, linkLabel, linkUrl, avatar: pendingAvatarBase64 };
    await setDoc(doc(db, "users", currentUserData.uid), updated, { merge: true });
    currentUserData = { ...currentUserData, ...updated };
    updateDashboardUI();
    document.getElementById("editProfileBox").classList.add("hidden");
    alert("Profil berhasil diperbarui!");
  } catch (err) {
    alert("Gagal menyimpan profil: " + err.message);
  } finally {
    btn.innerText = "Simpan Perubahan";
    btn.disabled = false;
  }
};

// Cover Photo Preview & Publish Post
window.previewCoverPhoto = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  pendingCoverBase64 = await compressImage(file, 720, 0.72);
  document.getElementById("postCoverPreview").src = pendingCoverBase64;
  document.getElementById("coverPreviewWrap").classList.remove("hidden");
};

window.publishPost = async () => {
  if (!currentUserData || currentUserData.status !== "approved") {
    return alert("Akun belum disetujui Admin.");
  }

  const location = document.getElementById("postLocation").value.trim();
  const dateVal = document.getElementById("postDate").value;
  const timeVal = document.getElementById("postTime").value;
  const driveLink = document.getElementById("postDrive").value.trim();
  const priceMin = parseInt(document.getElementById("postPriceMin").value, 10) || 0;
  const priceNote = document.getElementById("postPriceNote").value.trim();

  if (!location || !dateVal || !timeVal || !driveLink) {
    return alert("Lokasi, Tanggal, Jam Sesi, dan Link Galeri wajib diisi!");
  }
  if (priceMin < 20000) {
    return alert("Harga tebus foto Full HD minimal Rp 20.000!");
  }

  const btn = document.getElementById("btnPublishPost");
  btn.innerText = "Mengunggah...";
  btn.disabled = true;

  try {
    await addDoc(collection(db, "posts"), {
      fgUid: currentUserData.uid,
      fgBrand: currentUserData.brand,
      fgWa: currentUserData.wa,
      fgAvatar: currentUserData.avatar || "",
      location,
      sessionDate: dateVal,
      sessionTime: timeVal,
      driveLink,
      coverImage: pendingCoverBase64 || "",
      priceMin,
      priceNote,
      createdAt: Date.now()
    });

    alert("Sesi preview foto berhasil ditayangkan ke katalog!");
    document.getElementById("postLocation").value = "";
    document.getElementById("postDrive").value = "";
    document.getElementById("postPriceNote").value = "";
    document.getElementById("postCoverInput").value = "";
    document.getElementById("coverPreviewWrap").classList.add("hidden");
    pendingCoverBase64 = "";

    await loadPublicPosts();
    switchTab("catalog");
  } catch (err) {
    alert("Gagal menayangkan: " + err.message);
  } finally {
    btn.innerText = "Tayangkan ke Katalog";
    btn.disabled = false;
  }
};

// Format Date ID
function formatIndoDate(dateStr) {
  if (!dateStr) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]} ${months[parseInt(parts[1], 10) - 1]} ${parts[0]}`;
}

function formatRupiah(num) {
  return "Rp " + Number(num || 20000).toLocaleString("id-ID");
}

// Load & Render Catalog Posts
async function loadPublicPosts() {
  try {
    const q = query(collection(db, "posts"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    allPostsCache = [];
    snap.forEach((d) => allPostsCache.push({ id: d.id, ...d.data() }));
    renderPosts();
  } catch (err) {
    document.getElementById("postsList").innerHTML = `<div class="empty-box">Belum ada katalog foto yang diunggah.</div>`;
  }
}

window.filterPosts = () => renderPosts();
window.resetSearch = () => {
  document.getElementById("searchQuery").value = "";
  document.getElementById("searchDate").value = "";
  selectedFgUidFilter = null;
  document.getElementById("activeFilterBar").classList.add("hidden");
  renderPosts();
};

window.filterByFg = (uid, brandName) => {
  selectedFgUidFilter = uid;
  document.getElementById("filterLabel").innerText = `Katalog FG: ${brandName}`;
  document.getElementById("activeFilterBar").classList.remove("hidden");
  switchTab("catalog");
};

window.clearFgFilter = () => {
  selectedFgUidFilter = null;
  document.getElementById("activeFilterBar").classList.add("hidden");
  renderPosts();
};

function renderPosts() {
  const listEl = document.getElementById("postsList");
  const qText = (document.getElementById("searchQuery").value || "").toLowerCase().trim();
  const qDate = document.getElementById("searchDate").value;

  const filtered = allPostsCache.filter((p) => {
    if (selectedFgUidFilter && p.fgUid !== selectedFgUidFilter) return false;
    if (qDate && p.sessionDate !== qDate) return false;
    if (qText) {
      const hay = `${p.location || ""} ${p.fgBrand || ""} ${formatIndoDate(p.sessionDate)}`.toLowerCase();
      if (!hay.includes(qText)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-box">Tidak ada sesi foto yang cocok dengan pencarian.</div>`;
    return;
  }

  let html = "";
  filtered.forEach((p) => {
    const plat = detectPlatform(p.driveLink);
    const coverSrc = p.coverImage || getAutoCover(p.location, p.fgBrand);
    const avatarSrc = p.fgAvatar || getDefaultAvatar(p.fgBrand);
    const dateLabel = p.sessionDate ? `${formatIndoDate(p.sessionDate)} • Pukul ${p.sessionTime || "-"} WIB` : "";
    const waMsg = encodeURIComponent(`Halo ${p.fgBrand}, saya mau tebus foto HD dari MORNING SHOOT.
Sesi: ${p.location} (${formatIndoDate(p.sessionDate)})
Kode File Foto: `);
    const canDelete = currentUserData && (currentUserData.uid === p.fgUid || currentUserData.email.toLowerCase() === ADMIN_EMAIL.toLowerCase());

    html += `
      <article class="post-card">
        <div class="cover-wrap">
          <img src="${coverSrc}" alt="Cover" class="cover-img">
          <span class="platform-badge">${plat.icon} ${plat.label}</span>
          <span class="price-pill">Mulai ${formatRupiah(p.priceMin || 20000)}</span>
        </div>
        <div class="post-body">
          <div class="post-fg-row" onclick="filterByFg('${p.fgUid}', '${(p.fgBrand || "").replace(/'/g, "")}')">
            <img src="${avatarSrc}" alt="FG" class="avatar-sm">
            <span class="fg-link-name">${p.fgBrand} &rsaquo;</span>
          </div>
          <div class="post-title">${p.location}</div>
          <div class="post-datetime">📅 ${dateLabel}</div>
          ${p.priceNote ? `<div class="post-note">${p.priceNote}</div>` : ""}
          <div class="post-actions">
            <a href="${p.driveLink}" target="_blank" class="btn btn-primary">${plat.icon} Buka Preview</a>
            <a href="https://wa.me/${p.fgWa}?text=${waMsg}" target="_blank" class="btn btn-success">💬 Tebus HD (WA)</a>
          </div>
          ${canDelete ? `<button type="button" class="btn btn-danger-outline btn-sm" style="margin-top:8px;width:100%;" onclick="deletePost('${p.id}')">Hapus Sesi Ini</button>` : ""}
        </div>
      </article>
    `;
  });

  listEl.innerHTML = html;
}

window.deletePost = async (postId) => {
  if (!confirm("Hapus sesi preview foto ini dari katalog?")) return;
  await deleteDoc(doc(db, "posts", postId));
  await loadPublicPosts();
};

// Load Approved FG Directory
async function loadFgDirectory() {
  const dirEl = document.getElementById("fgDirectoryList");
  dirEl.innerHTML = `<div class="empty-box">Memuat daftar fotografer...</div>`;
  try {
    const snap = await getDocs(collection(db, "users"));
    let html = "";
    snap.forEach((d) => {
      const u = d.data();
      if (u.status !== "approved") return;
      const avatar = u.avatar || getDefaultAvatar(u.brand);
      let linksHtml = "";
      if (u.ig) {
        linksHtml += `<a href="https://instagram.com/${u.ig}" target="_blank" class="link-pill">📸 @${u.ig}</a>`;
      }
      if (u.linkUrl) {
        linksHtml += `<a href="${u.linkUrl}" target="_blank" class="link-pill">🔗 ${u.linkLabel || "Tautan"}</a>`;
      }

      html += `
        <div class="fg-card">
          <div class="fg-card-top">
            <img src="${avatar}" alt="${u.brand}" class="avatar-md">
            <div class="fg-card-info">
              <div class="fg-card-name">${u.brand} ✅</div>
              <div class="fg-card-bio">${u.bio || "Fotografer Sunmori terverifikasi di MORNING SHOOT."}</div>
              <div class="link-pills">${linksHtml}</div>
            </div>
          </div>
          <div class="fg-card-btns">
            <button type="button" class="btn btn-primary" onclick="filterByFg('${d.id}', '${(u.brand || "").replace(/'/g, "")}')">📂 Lihat Katalog</button>
            <a href="https://wa.me/${u.wa}" target="_blank" class="btn btn-success">💬 Chat WA</a>
          </div>
        </div>
      `;
    });
    dirEl.innerHTML = html || `<div class="empty-box">Belum ada fotografer yang terverifikasi.</div>`;
  } catch (err) {
    dirEl.innerHTML = `<div class="empty-box">Gagal memuat daftar fotografer.</div>`;
  }
}

// Super Admin: Only Manage FG Accounts & Registration Approvals
async function loadAllUsersForAdmin() {
  const listEl = document.getElementById("fgUsersList");
  const snap = await getDocs(collection(db, "users"));
  let html = "";
  snap.forEach((d) => {
    const u = d.data();
    if ((u.email || "").toLowerCase() === ADMIN_EMAIL.toLowerCase()) return;
    const isApproved = u.status === "approved";
    html += `
      <div class="admin-user-item">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${u.brand}</strong>
          <span class="badge-status ${isApproved ? "approved" : "pending"}">${isApproved ? "APPROVED" : "PENDING"}</span>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-top:4px;">Email: ${u.email} &bull; WA: ${u.wa}</div>
        <div class="admin-user-btns">
          ${!isApproved ? `<button type="button" class="btn btn-success" onclick="setFgStatus('${d.id}', 'approved')">✅ Setujui Akun</button>` : `<button type="button" class="btn btn-outline" onclick="setFgStatus('${d.id}', 'pending')">⏸ Tangguhkan</button>`}
          <button type="button" class="btn btn-danger" onclick="removeFgAccount('${d.id}', '${(u.brand || "").replace(/'/g, "")}')">🗑 Hapus Akun</button>
        </div>
      </div>
    `;
  });
  listEl.innerHTML = html || `<div class="empty-box">Belum ada fotografer lain yang mendaftar.</div>`;
}

window.setFgStatus = async (uid, status) => {
  await updateDoc(doc(db, "users", uid), { status });
  alert("Status akun FG berhasil diubah menjadi: " + status.toUpperCase());
  loadAllUsersForAdmin();
};

window.removeFgAccount = async (uid, brand) => {
  if (!confirm(`Hapus permanen akun FG "${brand}"?`)) return;
  await deleteDoc(doc(db, "users", uid));
  alert("Akun FG berhasil dihapus.");
  loadAllUsersForAdmin();
};

// Initial Load
loadPublicPosts();
