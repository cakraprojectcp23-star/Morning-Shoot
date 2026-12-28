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

    // Pastikan Super Admin selalu approved & role fg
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
  compressImageToBase64(file, 250, 0.8).then(base64 => {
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

// IMAGE COMPRESSION & UPLOAD (NO WATERMARK ADDED BY WEB)
function compressImageToBase64(file, maxWidth = 1080, quality = 0.78) {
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
        resolve(canvas.toDataURL("image/jpeg", quality));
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
    // Fallback jika preset belum aktif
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
    const matches = raw.match(/[A-Z]{1,2}\s*\d{1,4}\s*[A-Z]{0,3}/g);
    return matches ? matches.slice(0, 2).join(", ") : "";
  } catch (e) {
    return "";
  }
}

// UPLOAD MULTI-PHOTO ALBUM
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
    const uploadedPhotos = [];
    const total = files.length;

    for (let i = 0; i < total; i++) {
      const file = files[i];
      const pct = Math.round(((i + 0.3) / total) * 100);
      progFill.style.width = pct + "%";
      progText.innerText = `Memproses foto ${i + 1} dari ${total} (Upload & Scan AI)...`;

      // Kompres ringan tanpa menambahkan watermark web
      const compressed = await compressImageToBase64(file, 960, 0.72);
      const imageUrl = await uploadToCloudinaryOrFallback(compressed);
      const colorTag = await detectDominantColor(compressed);
      const plateText = await extractPlateOcr(compressed);

      const cleanCode = file.name.replace(/\.[^/.]+$/, "");
      uploadedPhotos.push({
        code: cleanCode || `FOTO_${i + 1}`,
        url: imageUrl,
        aiColor: colorTag,
        aiPlate: plateText,
        aiSearchText: `${cleanCode} ${colorTag} ${plateText} ${sessionTags}`.toLowerCase()
      });
    }

    progFill.style.width = "100%";
    progText.innerText = "Menyimpan album ke database...";

    await addDoc(collection(db, "albums"), {
      fgUid: currentUser.uid,
      fgBrand: currentUser.brand,
      fgWa: currentUser.wa,
      fgIg: currentUser.ig || "",
      fgAvatar: currentUser.avatar || "",
      title,
      date: dateVal,
      startTime,
      endTime,
      price,
      sessionTags,
      photos: uploadedPhotos,
      createdAt: Date.now()
    });

    alert(`Berhasil mengunggah ${uploadedPhotos.length} foto ke galeri!`);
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

function renderAlbums() {
  const feedEl = document.getElementById("albumsFeed");
  const aiQ = document.getElementById("searchAiInput").value.trim().toLowerCase();
  const dateQ = document.getElementById("searchDateInput").value.trim().toLowerCase();
  const fgQ = document.getElementById("searchFgInput").value.trim().toLowerCase();

  let html = "";
  allAlbumsCache.forEach(album => {
    const fgProfile = allUsersCache[album.fgUid] || {};
    const fgName = fgProfile.brand || album.fgBrand || "Fotografer";
    const fgAvatar = fgProfile.avatar || album.fgAvatar || "app-icon.png";

    const matchDate = !dateQ || `${album.date} ${album.title}`.toLowerCase().includes(dateQ);
    const matchFg = !fgQ || fgName.toLowerCase().includes(fgQ);
    if (!matchDate || !matchFg) return;

    let matchingPhotos = album.photos || [];
    if (aiQ) {
      matchingPhotos = matchingPhotos.filter(p =>
        (p.aiSearchText || "").includes(aiQ) ||
        `${album.title} ${album.sessionTags || ""}`.toLowerCase().includes(aiQ)
      );
    }

    if (matchingPhotos.length === 0) return;

    const canDelete = currentUser && (
      currentUser.uid === album.fgUid ||
      currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
    );

    const photosHtml = matchingPhotos.map((p, idx) => {
      const origIdx = (album.photos || []).indexOf(p);
      return `
        <div class="photo-thumb" onclick="openPhotoModal('${album.id}', ${origIdx >= 0 ? origIdx : idx})">
          <img src="${p.url}" alt="${p.code}" loading="lazy">
          <span class="thumb-code">${p.code}</span>
        </div>
      `;
    }).join("");

    html += `
      <article class="album-card">
        <div class="album-top">
          <div class="album-fg-info" onclick="openFgProfileModal('${album.fgUid}')">
            <img src="${fgAvatar}" alt="${fgName}" class="avatar-sm">
            <div>
              <span class="album-fg-name">${fgName}</span>
              <span class="album-time">📅 ${album.date} &bull; ⏰ ${album.startTime} - ${album.endTime} WIB</span>
            </div>
          </div>
          <span class="price-badge">Rp ${Number(album.price).toLocaleString("id-ID")}/foto</span>
        </div>

        <h3 class="album-title">${album.title}</h3>
        ${album.sessionTags ? `<p class="album-tags">🏷️ ${album.sessionTags}</p>` : ""}

        <div class="photo-grid">${photosHtml}</div>

        ${canDelete ? `<button type="button" class="btn btn-danger btn-sm" style="margin-top:12px;" onclick="deleteAlbum('${album.id}')">🗑️ Hapus Album</button>` : ""}
      </article>
    `;
  });

  feedEl.innerHTML = html || `<div class="card empty-state">Tidak ada foto atau sesi yang cocok dengan pencarian.</div>`;
}

window.deleteAlbum = async (albumId) => {
  if (!confirm("Yakin ingin menghapus album foto ini?")) return;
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
  document.getElementById("modalAlbumTitle").innerText = `${album.title} (${album.date})`;
  document.getElementById("modalFgInfo").innerText = `Fotografer: ${fgName} • Jam ${album.startTime} - ${album.endTime}`;
  document.getElementById("modalPriceText").innerText = `Harga Tebus Full HD: Rp ${Number(album.price).toLocaleString("id-ID")}`;

  const msg = encodeURIComponent(
    `Halo ${fgName}, saya ingin tebus foto Full HD dari MORNING SHOOT:
` +
    `- Sesi: ${album.title} (${album.date})
` +
    `- Kode Foto: ${photo.code}
` +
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
          <div style="font-weight:800; font-size:13px;">${a.title}</div>
          <div style="font-size:11px; color:var(--muted);">📅 ${a.date} (${a.startTime} - ${a.endTime}) &bull; ${(a.photos || []).length} Foto</div>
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
