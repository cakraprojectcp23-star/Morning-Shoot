import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// =========================================================================
// SUPER ADMIN UTAMA (CAKRA HIKARI)
const ADMIN_EMAIL = "cakraproject.cp23@gmail.com";
// =========================================================================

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
let usersMap = {};

function formatWaNumber(wa) {
  let clean = String(wa || "").replace(/[^0-9]/g, "");
  if (clean.startsWith("0")) {
    clean = "62" + clean.slice(1);
  }
  return clean;
}

function cleanIgUsername(ig) {
  return String(ig || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/\/+$/, "");
}

function getDefaultAvatar(name) {
  const initial = (name || "FG").trim().charAt(0).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <rect width="120" height="120" fill="#1b1b22"/>
    <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ef4444" font-family="sans-serif" font-weight="bold" font-size="52">${initial}</text>
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

// Kompres foto profil ke 150x150px JPEG agar ringan & tidak melebihi batas Firestore
function compressImageFile(file) {
  return new Promise((resolve) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 150;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.onerror = () => resolve("");
      img.src = e.target.result;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

// Preview langsung saat memilih foto di form Edit Profil
window.previewSelectedAvatar = (input) => {
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = (e) => {
      document.getElementById("editAvatarPreview").src = e.target.result;
    };
    reader.readAsDataURL(input.files[0]);
  }
};

// THEME SWITCHER
window.setTheme = (themeName) => {
  document.documentElement.setAttribute("data-theme", themeName);
  localStorage.setItem("morning_ride_theme", themeName);
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-set-theme") === themeName);
  });
};
window.setTheme(localStorage.getItem("morning_ride_theme") || "racing");

// NAVIGATION TABS
window.switchTab = (tab) => {
  document.getElementById("catalogSection").classList.toggle("hidden", tab !== "catalog");
  document.getElementById("directorySection").classList.toggle("hidden", tab !== "directory");
  document.getElementById("fgSection").classList.toggle("hidden", tab !== "fg");

  document.getElementById("tabCatalogBtn").classList.toggle("active", tab === "catalog");
  document.getElementById("tabDirBtn").classList.toggle("active", tab === "directory");
  document.getElementById("tabFgBtn").classList.toggle("active", tab === "fg");

  if (tab === "directory") {
    loadAllUsersAndDirectory();
  }
};

// FILTER BY SPECIFIC FG FROM DIRECTORY
window.viewFgCatalog = (fgName) => {
  window.switchTab("catalog");
  document.getElementById("searchInput").value = fgName;
  window.filterPosts();
};

// RESET AI FILTER
window.resetAiFilter = () => {
  document.getElementById("aiMotorInput").value = "";
  document.getElementById("aiColorInput").value = "";
  document.getElementById("aiPlateInput").value = "";
  document.getElementById("searchInput").value = "";
  window.filterPosts();
};

// TOGGLE LOGIN / REGISTER
window.toggleAuthMode = () => {
  isRegisterMode = !isRegisterMode;
  document.getElementById("registerFields").classList.toggle("hidden", !isRegisterMode);
  document.getElementById("authTitle").innerText = isRegisterMode
    ? "Daftar Fotografer (FG) Baru"
    : "Login Fotografer (FG)";
  document.getElementById("btnSubmitAuth").innerText = isRegisterMode
    ? "Daftar Sekarang"
    : "Masuk (Login)";
  document.getElementById("btnToggleAuth").innerText = isRegisterMode
    ? "Sudah punya akun? Login di sini"
    : "Belum punya akun? Daftar FG Baru";
};

// AUTH HANDLER
window.handleAuth = async () => {
  const email = document.getElementById("authEmail").value.trim();
  const pass = document.getElementById("authPass").value.trim();
  if (!email || !pass) return alert("Email dan password wajib diisi!");

  const btn = document.getElementById("btnSubmitAuth");
  const oldText = btn.innerText;
  btn.innerText = "Memproses...";
  btn.disabled = true;

  try {
    if (isRegisterMode) {
      const brand = document.getElementById("regBrand").value.trim();
      const waRaw = document.getElementById("regWa").value.trim();
      const igRaw = document.getElementById("regIg").value.trim();
      const bioRaw = document.getElementById("regBio").value.trim();
      const avatarFile = document.getElementById("regAvatarFile").files[0];

      if (!brand || !waRaw) {
        btn.innerText = oldText;
        btn.disabled = false;
        return alert("Nama Brand dan Nomor WA wajib diisi!");
      }

      const avatarBase64 = await compressImageFile(avatarFile);
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const isSuperAdmin = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

      await setDoc(doc(db, "users", cred.user.uid), {
        brand: brand,
        wa: formatWaNumber(waRaw),
        ig: cleanIgUsername(igRaw),
        bio: bioRaw,
        avatar: avatarBase64,
        email: email,
        status: isSuperAdmin ? "approved" : "pending"
      });

      alert(
        isSuperAdmin
          ? "Akun Admin berhasil dibuat!"
          : "Pendaftaran berhasil! Tunggu persetujuan Admin (Cakra Hikari)."
      );
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (err) {
    alert("Gagal: " + err.message);
  } finally {
    btn.innerText = oldText;
    btn.disabled = false;
  }
};

window.logoutUser = () => signOut(auth);

// TOGGLE EDIT PROFIL
window.toggleEditProfile = () => {
  const box = document.getElementById("editProfileBox");
  const isNowHidden = box.classList.toggle("hidden");
  if (!isNowHidden && currentUserData) {
    document.getElementById("editAvatarPreview").src =
      currentUserData.avatar || getDefaultAvatar(currentUserData.brand);
    document.getElementById("editBrand").value = currentUserData.brand || "";
    document.getElementById("editBio").value = currentUserData.bio || "";
    document.getElementById("editIg").value = currentUserData.ig || "";
    document.getElementById("editWa").value = currentUserData.wa || "";
    document.getElementById("editAvatarFile").value = "";
  }
};

// SIMPAN PENGATURAN PROFIL & FOTO
window.saveProfileChanges = async () => {
  if (!currentUserData) return alert("Silakan login ulang terlebih dahulu.");

  const brand = document.getElementById("editBrand").value.trim();
  const bio = document.getElementById("editBio").value.trim();
  const ig = cleanIgUsername(document.getElementById("editIg").value);
  const wa = formatWaNumber(document.getElementById("editWa").value);
  const avatarInput = document.getElementById("editAvatarFile");
  const avatarFile = avatarInput.files ? avatarInput.files[0] : null;

  if (!brand || !wa) return alert("Nama Brand dan Nomor WA wajib diisi!");

  const btn = document.getElementById("btnSaveProfile");
  btn.innerText = "Menyimpan...";
  btn.disabled = true;

  try {
    let avatarData = currentUserData.avatar || "";
    if (avatarFile) {
      avatarData = await compressImageFile(avatarFile);
    }

    const updatedPayload = {
      brand: brand,
      bio: bio,
      ig: ig,
      wa: wa,
      avatar: avatarData,
      email: currentUserData.email,
      status: currentUserData.status || "approved"
    };

    // Gunakan setDoc dengan merge:true agar aman meski dokumen user baru dibuat
    await setDoc(doc(db, "users", currentUserData.uid), updatedPayload, { merge: true });

    currentUserData = { uid: currentUserData.uid, ...updatedPayload };
    updateDashboardUI();

    document.getElementById("editProfileBox").classList.add("hidden");
    alert("Profil & foto berhasil disimpan!");
    await loadAllUsersAndDirectory();
    renderPosts(allPostsCache);
  } catch (err) {
    alert("Gagal menyimpan profil: " + err.message);
  } finally {
    btn.innerText = "Simpan Pengaturan Profil";
    btn.disabled = false;
  }
};

function updateDashboardUI() {
  if (!currentUserData) return;
  document.getElementById("dashBrandName").innerText = currentUserData.brand;
  document.getElementById("dashAvatarImg").src =
    currentUserData.avatar || getDefaultAvatar(currentUserData.brand);
  document.getElementById("dashBioText").innerText =
    currentUserData.bio || "Belum ada bio. Klik Pengaturan Edit Profil untuk menambahkan bio.";

  const igText = currentUserData.ig ? `@${currentUserData.ig}` : "Belum diisi";
  document.getElementById("dashContacts").innerText = `IG: ${igText} | WA: ${currentUserData.wa}`;

  const badge = document.getElementById("dashStatusBadge");
  badge.innerText = currentUserData.status.toUpperCase();
  badge.className =
    currentUserData.status === "approved" ? "status-approved" : "status-pending";

  const isApproved = currentUserData.status === "approved";
  document.getElementById("pendingNotice").classList.toggle("hidden", isApproved);
  document.getElementById("uploadPostBox").classList.toggle("hidden", !isApproved);
}

onAuthStateChanged(auth, async (user) => {
  if (user) {
    document.getElementById("authBox").classList.add("hidden");
    document.getElementById("dashboardBox").classList.remove("hidden");

    const userRef = doc(db, "users", user.uid);
    const userDoc = await getDoc(userRef);
    const isSuperAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

    if (userDoc.exists()) {
      let data = userDoc.data();
      const fixedWa = formatWaNumber(data.wa);

      if ((isSuperAdmin && data.status !== "approved") || data.wa !== fixedWa) {
        data.status = isSuperAdmin ? "approved" : data.status;
        data.wa = fixedWa;
        await setDoc(userRef, { status: data.status, wa: fixedWa }, { merge: true });
      }

      currentUserData = { uid: user.uid, ...data };
    } else {
      // Auto-buat profil jika akun Authentication ada namun dokumen Firestore terhapus
      const fallbackData = {
        brand: isSuperAdmin ? "Morning Ride (Admin)" : user.email.split("@")[0],
        wa: "",
        ig: "",
        bio: "",
        avatar: "",
        email: user.email,
        status: isSuperAdmin ? "approved" : "pending"
      };
      await setDoc(userRef, fallbackData);
      currentUserData = { uid: user.uid, ...fallbackData };
    }

    updateDashboardUI();

    if (isSuperAdmin) {
      document.getElementById("adminPanelBox").classList.remove("hidden");
    } else {
      document.getElementById("adminPanelBox").classList.add("hidden");
    }

    await loadAllUsersAndDirectory();
    renderPosts(allPostsCache);
  } else {
    document.getElementById("authBox").classList.remove("hidden");
    document.getElementById("dashboardBox").classList.add("hidden");
    currentUserData = null;
    renderPosts(allPostsCache);
  }
});

// PUBLISH POST WITH AI TAGS
window.publishPost = async () => {
  const title = document.getElementById("postTitle").value.trim();
  const drive = document.getElementById("postDrive").value.trim();
  const aiMotors = document.getElementById("postAiMotors").value.trim();
  const aiColors = document.getElementById("postAiColors").value.trim();
  const aiPlates = document.getElementById("postAiPlates").value.trim();
  const price = document.getElementById("postPrice").value.trim();

  if (!title || !drive || !price) {
    return alert("Tanggal/Lokasi, Link Drive, dan Daftar Harga wajib diisi!");
  }

  const btn = document.getElementById("btnPublishPost");
  btn.innerText = "Menayangkan...";
  btn.disabled = true;

  try {
    await addDoc(collection(db, "posts"), {
      fgUid: currentUserData.uid,
      fgBrand: currentUserData.brand,
      fgWa: formatWaNumber(currentUserData.wa),
      fgIg: cleanIgUsername(currentUserData.ig),
      fgAvatar: currentUserData.avatar || "",
      title: title,
      driveLink: drive,
      aiMotors: aiMotors,
      aiColors: aiColors,
      aiPlates: aiPlates,
      priceList: price,
      createdAt: Date.now()
    });

    alert("Katalog & Tag AI berhasil ditayangkan!");
    document.getElementById("postTitle").value = "";
    document.getElementById("postDrive").value = "";
    document.getElementById("postAiMotors").value = "";
    document.getElementById("postAiColors").value = "";
    document.getElementById("postAiPlates").value = "";
    document.getElementById("postPrice").value = "";
    await loadPublicPosts();
  } catch (err) {
    alert("Gagal posting: " + err.message);
  } finally {
    btn.innerText = "Tayangkan ke Katalog";
    btn.disabled = false;
  }
};

// LOAD DIRECTORY & ADMIN USERS
async function loadAllUsersAndDirectory() {
  const dirEl = document.getElementById("fgDirectoryList");
  const adminUsersEl = document.getElementById("fgUsersList");

  try {
    const snap = await getDocs(collection(db, "users"));
    usersMap = {};
    let dirHtml = "";
    let adminHtml = "";

    snap.forEach((uDoc) => {
      const u = uDoc.data();
      usersMap[uDoc.id] = u;

      const brandName = u.brand || "Fotografer Sunmori";
      const avatarSrc = u.avatar || getDefaultAvatar(brandName);
      const waNum = formatWaNumber(u.wa);
      const igUser = cleanIgUsername(u.ig);
      const bioText = u.bio || "Fotografer resmi komunitas Morning Ride.";
      const waGreet = encodeURIComponent(`Halo ${brandName}, saya lihat profil kamu di Morning Ride.`);
      const isUserAdmin = u.email && u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

      // Tampilkan di tab Akun FG jika status approved (atau jika dia Super Admin)
      if (u.status === "approved" || isUserAdmin) {
        dirHtml += `
          <div class="fg-card">
            <div class="fg-card-top">
              <img src="${avatarSrc}" alt="${brandName}" class="avatar-md">
              <div class="fg-card-info">
                <h3>${brandName}</h3>
                <span class="verified-badge">${isUserAdmin ? "Founder & Official FG" : "Official Photographer"}</span>
              </div>
            </div>
            <div class="fg-bio-box">${bioText}</div>
            <div class="fg-social-row">
              <button type="button" class="btn btn-primary btn-sm" onclick="viewFgCatalog('${brandName.replace(/'/g, "\'")}')">Lihat Katalog</button>
              ${
                igUser
                  ? `<a href="https://instagram.com/${igUser}" target="_blank" class="btn btn-ig btn-sm">Instagram</a>`
                  : `<span class="btn btn-outline btn-sm" style="opacity:0.5; cursor:default;">No IG</span>`
              }
              ${
                waNum
                  ? `<a href="https://wa.me/${waNum}?text=${waGreet}" target="_blank" class="btn btn-success btn-sm">WhatsApp</a>`
                  : `<span class="btn btn-outline btn-sm" style="opacity:0.5; cursor:default;">No WA</span>`
              }
            </div>
          </div>
        `;
      }

      // Panel Admin untuk mengelola semua FG lain
      if (!isUserAdmin) {
        const statusStr = u.status || "pending";
        adminHtml += `
          <div class="admin-user-item">
            <div class="admin-user-header">
              <img src="${avatarSrc}" alt="${brandName}" class="avatar-sm">
              <div>
                <div style="font-weight:800; font-size:14px;">
                  ${brandName} <span class="${
          statusStr === "approved" ? "status-approved" : "status-pending"
        }">${statusStr.toUpperCase()}</span>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted);">
                  ${u.email || "-"} &bull; WA: ${waNum || "-"} ${igUser ? `&bull; @${igUser}` : ""}
                </div>
              </div>
            </div>
            <div class="admin-actions">
              <button type="button" class="btn btn-success" onclick="setUserStatus('${uDoc.id}', 'approved')">Setujui</button>
              <button type="button" class="btn btn-outline" onclick="setUserStatus('${uDoc.id}', 'pending')">Tangguhkan</button>
              <button type="button" class="btn btn-danger" onclick="deleteUserAccount('${uDoc.id}', '${brandName.replace(/'/g, "\'")}')">Hapus</button>
            </div>
          </div>
        `;
      }
    });

    dirEl.innerHTML =
      dirHtml || "<div class='empty-state'>Belum ada fotografer terdaftar.</div>";
    if (adminUsersEl) {
      adminUsersEl.innerHTML =
        adminHtml || "<div class='empty-state'>Belum ada FG lain yang mendaftar.</div>";
    }
  } catch (err) {
    dirEl.innerHTML = `<div class='empty-state'>Gagal memuat daftar FG: ${err.message}</div>`;
  }
}

window.setUserStatus = async (uid, newStatus) => {
  await updateDoc(doc(db, "users", uid), { status: newStatus });
  alert("Status akun FG diubah menjadi: " + newStatus.toUpperCase());
  await loadAllUsersAndDirectory();
};

window.deleteUserAccount = async (uid, brandName) => {
  if (!confirm(`Yakin ingin menghapus permanen akun FG "${brandName}"?`)) return;
  await deleteDoc(doc(db, "users", uid));
  alert(`Akun FG "${brandName}" telah dihapus.`);
  await loadAllUsersAndDirectory();
};

// LOAD PUBLIC CATALOG
async function loadPublicPosts() {
  const listEl = document.getElementById("postsList");
  try {
    const q = query(collection(db, "posts"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    allPostsCache = [];
    snap.forEach((docSnap) => {
      allPostsCache.push({ id: docSnap.id, ...docSnap.data() });
    });
    renderPosts(allPostsCache);
  } catch (err) {
    listEl.innerHTML = "<div class='empty-state'>Belum ada katalog foto yang diunggah.</div>";
  }
}

function renderPosts(posts) {
  const listEl = document.getElementById("postsList");
  const countEl = document.getElementById("aiResultCount");
  if (countEl) {
    countEl.innerText = `Ditemukan ${posts.length} sesi katalog foto`;
  }

  if (!posts.length) {
    listEl.innerHTML = "<div class='empty-state'>Tidak ada katalog foto yang cocok dengan pencarian.</div>";
    return;
  }

  let html = "";
  posts.forEach((p) => {
    const latestUser = usersMap[p.fgUid] || {};
    const brandName = latestUser.brand || p.fgBrand || "Fotografer";
    const waNum = formatWaNumber(latestUser.wa || p.fgWa);
    const igUser = cleanIgUsername(latestUser.ig || p.fgIg);
    const avatarSrc = latestUser.avatar || p.fgAvatar || getDefaultAvatar(brandName);

    const waText = encodeURIComponent(
      `Halo ${brandName}, saya mau order foto Sunmori (${p.title}). Kode foto: `
    );
    const canDelete =
      currentUserData &&
      (currentUserData.uid === p.fgUid ||
        currentUserData.email.toLowerCase() === ADMIN_EMAIL.toLowerCase());

    let tagsHtml = "";
    if (p.aiMotors) tagsHtml += `<span class="ai-tag-pill">Motor: ${p.aiMotors}</span>`;
    if (p.aiColors) tagsHtml += `<span class="ai-tag-pill">Warna: ${p.aiColors}</span>`;
    if (p.aiPlates) tagsHtml += `<span class="ai-tag-pill">Plat: ${p.aiPlates}</span>`;

    html += `
      <article class="post-card">
        <div class="post-header">
          <div class="post-author">
            <img src="${avatarSrc}" alt="${brandName}" class="avatar-sm">
            <div>
              <span class="author-name">${brandName}</span>
              <span class="author-sub">Official Photographer</span>
            </div>
          </div>
          ${
            igUser
              ? `<a href="https://instagram.com/${igUser}" target="_blank" class="ig-chip">@${igUser}</a>`
              : ""
          }
        </div>

        <h3 class="post-title">${p.title}</h3>
        ${tagsHtml ? `<div class="ai-tags-row">${tagsHtml}</div>` : ""}

        <div class="post-price-box">
          <span class="price-label">Daftar Harga Paket Foto HD</span>${p.priceList}
        </div>

        <div class="action-row">
          <a href="${p.driveLink}" target="_blank" class="btn btn-primary btn-sm">Buka Preview Drive</a>
          <a href="https://wa.me/${waNum}?text=${waText}" target="_blank" class="btn btn-success btn-sm">Order via WA</a>
        </div>

        ${
          canDelete
            ? `<button type="button" class="btn btn-danger btn-sm" style="width:100%; margin-top:8px;" onclick="deletePost('${p.id}')">Hapus Katalog Ini</button>`
            : ""
        }
      </article>
    `;
  });
  listEl.innerHTML = html;
}

window.filterPosts = () => {
  const qMotor = document.getElementById("aiMotorInput").value.trim().toLowerCase();
  const qColor = document.getElementById("aiColorInput").value.trim().toLowerCase();
  const qPlate = document.getElementById("aiPlateInput").value.trim().toLowerCase();
  const qGeneral = document.getElementById("searchInput").value.trim().toLowerCase();

  const filtered = allPostsCache.filter((p) => {
    const latestUser = usersMap[p.fgUid] || {};
    const brandName = (latestUser.brand || p.fgBrand || "").toLowerCase();
    const title = (p.title || "").toLowerCase();
    const motors = (p.aiMotors || "").toLowerCase();
    const colors = (p.aiColors || "").toLowerCase();
    const plates = (p.aiPlates || "").toLowerCase();

    const matchMotor = !qMotor || motors.includes(qMotor) || title.includes(qMotor);
    const matchColor = !qColor || colors.includes(qColor) || title.includes(qColor);
    const matchPlate = !qPlate || plates.includes(qPlate) || title.includes(qPlate);
    const matchGeneral =
      !qGeneral ||
      title.includes(qGeneral) ||
      brandName.includes(qGeneral) ||
      motors.includes(qGeneral);

    return matchMotor && matchColor && matchPlate && matchGeneral;
  });

  renderPosts(filtered);
};

window.deletePost = async (postId) => {
  if (!confirm("Yakin hapus katalog foto ini?")) return;
  await deleteDoc(doc(db, "posts", postId));
  await loadPublicPosts();
};

(async function initApp() {
  await loadAllUsersAndDirectory();
  await loadPublicPosts();
})();
