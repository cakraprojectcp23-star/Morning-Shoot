import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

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

let selectedRole = "rider";
let isRegisterMode = false;
let currentProfile = null;
let allAlbums = [];
let allSets = [];
let allUsersMap = {};
let activeAlbumId = null;
let activeSetId = null;
let pendingAvatarBase64 = null;

// THEME SWITCHER
window.setTheme = (theme) => {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("ms_theme", theme);
  document.querySelectorAll(".theme-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.t === theme);
  });
};
const savedTheme = localStorage.getItem("ms_theme") || "editorial";
setTheme(savedTheme);

// NAVIGATION
window.switchView = (viewName) => {
  document.querySelectorAll(".view-section").forEach(s => s.classList.add("hidden"));
  document.querySelectorAll(".tab-link").forEach(t => t.classList.remove("active"));
  document.getElementById("view-" + viewName).classList.remove("hidden");
  document.getElementById("nav-" + viewName).classList.add("active");

  if (viewName === "collections") {
    closeAlbumDetail();
    loadCollectionsData();
  } else if (viewName === "photographers") {
    renderPhotographersDirectory();
  }
};

window.switchStudioTab = (tab) => {
  document.getElementById("studioUploadPane").classList.toggle("hidden", tab !== "upload");
  document.getElementById("studioProfilePane").classList.toggle("hidden", tab !== "profile");
  document.getElementById("studioAdminPane").classList.toggle("hidden", tab !== "admin");

  document.getElementById("stTabUpload").classList.toggle("active", tab === "upload");
  document.getElementById("stTabProfile").classList.toggle("active", tab === "profile");
  document.getElementById("stTabAdmin").classList.toggle("active", tab === "admin");

  if (tab === "admin") loadAdminUsersList();
};

// AUTH ROLE & MODE
window.selectRole = (role) => {
  selectedRole = role;
  document.getElementById("roleRiderBtn").classList.toggle("active", role === "rider");
  document.getElementById("roleFgBtn").classList.toggle("active", role === "fg");
  updateAuthLabels();
};

window.toggleRegisterMode = () => {
  isRegisterMode = !isRegisterMode;
  document.getElementById("registerExtraFields").classList.toggle("hidden", !isRegisterMode);
  updateAuthLabels();
};

function updateAuthLabels() {
  const isFg = selectedRole === "fg";
  document.getElementById("fgOnlyRegisterFields").classList.toggle("hidden", !(isRegisterMode && isFg));
  document.getElementById("nameFieldLabel").innerText = isFg ? "Nama Brand / Studio Fotografi" : "Nama Lengkap / Panggilan";
  document.getElementById("authHeading").innerText = (isRegisterMode ? "Daftar Akun " : "Masuk sebagai ") + (isFg ? "Fotografer (FG)" : "Riders");
  document.getElementById("btnAuthAction").innerText = isRegisterMode ? "Daftar Sekarang" : "Masuk Sekarang";
  document.getElementById("btnSwitchAuthMode").innerText = isRegisterMode ? "Sudah punya akun? Masuk di sini" : "Belum punya akun? Daftar Baru";
}

function normalizeWa(raw) {
  let num = String(raw || "").replace(/[^0-9]/g, "");
  if (num.startsWith("0")) num = "62" + num.slice(1);
  return num;
}

window.submitAuth = async () => {
  const email = document.getElementById("authEmail").value.trim();
  const pass = document.getElementById("authPassword").value.trim();
  if (!email || !pass) return alert("Email dan password wajib diisi.");

  const btn = document.getElementById("btnAuthAction");
  btn.disabled = true;
  btn.innerText = "Memproses...";

  try {
    if (isRegisterMode) {
      const name = document.getElementById("regName").value.trim();
      if (!name) throw new Error("Nama wajib diisi.");

      const isAdmin = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      const roleToSave = isAdmin ? "fg" : selectedRole;
      let waNum = "";

      if (roleToSave === "fg") {
        waNum = normalizeWa(document.getElementById("regWa").value);
        if (!waNum) throw new Error("Nomor WhatsApp wajib diisi untuk fotografer.");
      }

      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await setDoc(doc(db, "users", cred.user.uid), {
        role: roleToSave,
        brand: name,
        wa: waNum,
        email: email,
        ig: "",
        bio: "",
        linkLabel: "",
        linkUrl: "",
        avatar: "",
        status: (roleToSave === "rider" || isAdmin) ? "approved" : "pending",
        createdAt: Date.now()
      });
      alert(isAdmin ? "Akun Administrator Cakra Hikari aktif!" : (roleToSave === "fg" ? "Pendaftaran FG berhasil. Menunggu persetujuan Administrator." : "Akun Riders berhasil dibuat!"));
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (e) {
    alert("Gagal: " + e.message);
  } finally {
    btn.disabled = false;
    updateAuthLabels();
  }
};

window.handleLogout = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentProfile = null;
    document.getElementById("authContainer").classList.remove("hidden");
    document.getElementById("loggedInDashboard").classList.add("hidden");
    return;
  }

  document.getElementById("authContainer").classList.add("hidden");
  document.getElementById("loggedInDashboard").classList.remove("hidden");

  const snap = await getDoc(doc(db, "users", user.uid));
  const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  if (snap.exists()) {
    currentProfile = { uid: user.uid, ...snap.data() };
    // Auto-heal admin privileges and WA format
    if (isAdmin && (currentProfile.status !== "approved" || currentProfile.role !== "fg")) {
      currentProfile.status = "approved";
      currentProfile.role = "fg";
      await setDoc(doc(db, "users", user.uid), { status: "approved", role: "fg" }, { merge: true });
    }
    if (currentProfile.wa && currentProfile.wa.startsWith("0")) {
      currentProfile.wa = normalizeWa(currentProfile.wa);
      await setDoc(doc(db, "users", user.uid), { wa: currentProfile.wa }, { merge: true });
    }
  } else {
    currentProfile = {
      uid: user.uid,
      role: isAdmin ? "fg" : "rider",
      brand: isAdmin ? "MORNING SHOOT" : user.email.split("@")[0],
      email: user.email,
      wa: "",
      status: isAdmin ? "approved" : "approved"
    };
    await setDoc(doc(db, "users", user.uid), currentProfile);
  }

  document.getElementById("dashDisplayName").innerText = currentProfile.brand || currentProfile.email;
  document.getElementById("dashAvatarImg").src = currentProfile.avatar || "app-icon.png";

  const roleBadge = document.getElementById("dashRoleBadge");
  const isRider = currentProfile.role === "rider" && !isAdmin;
  const isApprovedFg = (currentProfile.role === "fg" && currentProfile.status === "approved") || isAdmin;

  roleBadge.innerText = isAdmin ? "ADMINISTRATOR" : (isRider ? "RIDERS" : (isApprovedFg ? "FOTOGRAFER AKTIF" : "MENUNGGU PERSETUJUAN"));

  document.getElementById("riderWelcomeCard").classList.toggle("hidden", !isRider);
  document.getElementById("fgPendingCard").classList.toggle("hidden", isRider || isApprovedFg);
  document.getElementById("fgStudioArea").classList.toggle("hidden", !isApprovedFg);
  document.getElementById("stTabAdmin").classList.toggle("hidden", !isAdmin);

  if (isApprovedFg) {
    fillProfileEditForm();
    await loadCollectionsData();
    populateOwnAlbumsDropdown();
  }
});

// IMAGE COMPRESSION (NO WATERMARK ADDED)
function compressImageFile(file, maxWidth = 1000, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          dataUrl: canvas.toDataURL("image/jpeg", quality),
          canvas: canvas
        });
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// LOCAL AI COLOR & KEYWORD EXTRACTOR (FAST & NO API KEY NEEDED)
function analyzePhotoLocally(canvas, fileName) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  // Sample center area where bike/rider usually is
  const data = ctx.getImageData(Math.floor(w * 0.25), Math.floor(h * 0.25), Math.floor(w * 0.5), Math.floor(h * 0.5)).data;
  let r = 0, g = 0, b = 0, count = 0;
  for (let i = 0; i < data.length; i += 40) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    count++;
  }
  r = Math.round(r / count);
  g = Math.round(g / count);
  b = Math.round(b / count);

  let colorTag = "Hitam Gelap";
  if (r > 180 && g > 180 && b > 180) colorTag = "Putih Silver";
  else if (r > 150 && g < 90 && b < 90) colorTag = "Merah";
  else if (b > 140 && r < 100) colorTag = "Biru";
  else if (g > 140 && r < 110) colorTag = "Hijau";
  else if (r > 180 && g > 140 && b < 90) colorTag = "Kuning Oranye";

  const cleanName = fileName.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
  return `${colorTag} ${cleanName}`;
}

// CREATE MAIN ALBUM
window.createNewAlbum = async () => {
  const title = document.getElementById("newAlbumTitle").value.trim();
  const dateVal = document.getElementById("newAlbumDate").value;
  const price = Number(document.getElementById("newAlbumPrice").value || 20000);
  const note = document.getElementById("newAlbumNote").value.trim();

  if (!title || !dateVal) return alert("Judul event dan tanggal wajib diisi.");
  if (price < 20000) return alert("Harga tebus foto minimal Rp 20.000.");

  try {
    await addDoc(collection(db, "albums"), {
      fgUid: currentProfile.uid,
      fgBrand: currentProfile.brand,
      fgWa: currentProfile.wa,
      title: title,
      date: dateVal,
      price: price,
      note: note || `Rp ${price.toLocaleString("id-ID")} / foto HD`,
      coverPhoto: "",
      createdAt: Date.now()
    });
    alert("Album utama berhasil dibuat! Sekarang pilih album tersebut untuk menambahkan Sub-Folder Jam.");
    document.getElementById("newAlbumTitle").value = "";
    document.getElementById("newAlbumNote").value = "";
    await loadCollectionsData();
    populateOwnAlbumsDropdown();
  } catch (e) {
    alert("Gagal membuat album: " + e.message);
  }
};

// UPLOAD PHOTOS INTO SPECIFIC TIME SET (PIXIESET STYLE)
window.uploadPhotosToSet = async () => {
  const albumId = document.getElementById("selectTargetAlbum").value;
  const setName = document.getElementById("setTimeName").value.trim();
  const files = document.getElementById("setPhotosInput").files;

  if (!albumId) return alert("Pilih Album Tujuan terlebih dahulu.");
  if (!setName) return alert("Isi Nama Sub-Folder / Sesi Jam (misal: Sesi 07.00 - 08.00 WIB).");
  if (!files || files.length === 0) return alert("Pilih minimal 1 foto dari galeri.");

  const btn = document.getElementById("btnUploadSet");
  const prog = document.getElementById("uploadProgressBox");
  btn.disabled = true;
  prog.classList.remove("hidden");

  try {
    let currentBatch = [];
    let currentBytes = 0;
    let partIndex = 1;
    let firstCover = "";

    for (let i = 0; i < files.length; i++) {
      prog.innerText = `Memproses foto ${i + 1} dari ${files.length} (Kompresi & AI Tagging)...`;
      const { dataUrl, canvas } = await compressImageFile(files[i], 960, 0.70);
      if (!firstCover) firstCover = dataUrl;

      const aiTags = analyzePhotoLocally(canvas, files[i].name);
      const photoObj = {
        name: files[i].name,
        url: dataUrl,
        aiTags: aiTags
      };

      const itemSize = JSON.stringify(photoObj).length;
      if (currentBytes + itemSize > 650000 && currentBatch.length > 0) {
        await addDoc(collection(db, "album_sets"), {
          albumId: albumId,
          fgUid: currentProfile.uid,
          setName: partIndex === 1 ? setName : `${setName} (Part ${partIndex})`,
          photos: currentBatch,
          createdAt: Date.now() + partIndex
        });
        partIndex++;
        currentBatch = [];
        currentBytes = 0;
      }

      currentBatch.push(photoObj);
      currentBytes += itemSize;
    }

    if (currentBatch.length > 0) {
      await addDoc(collection(db, "album_sets"), {
        albumId: albumId,
        fgUid: currentProfile.uid,
        setName: partIndex === 1 ? setName : `${setName} (Part ${partIndex})`,
        photos: currentBatch,
        createdAt: Date.now() + partIndex
      });
    }

    // Set album cover if empty
    const targetAlbum = allAlbums.find(a => a.id === albumId);
    if (targetAlbum && !targetAlbum.coverPhoto && firstCover) {
      await updateDoc(doc(db, "albums", albumId), { coverPhoto: firstCover });
    }

    alert(`Berhasil mengunggah ${files.length} foto ke "${setName}"!`);
    document.getElementById("setTimeName").value = "";
    document.getElementById("setPhotosInput").value = "";
    await loadCollectionsData();
    populateOwnAlbumsDropdown();
  } catch (e) {
    alert("Terjadi kesalahan saat upload: " + e.message);
  } finally {
    btn.disabled = false;
    prog.classList.add("hidden");
  }
};

function populateOwnAlbumsDropdown() {
  if (!currentProfile) return;
  const sel = document.getElementById("selectTargetAlbum");
  const myAlbums = allAlbums.filter(a => a.fgUid === currentProfile.uid);
  sel.innerHTML = `<option value="">-- Pilih Album Anda (${myAlbums.length}) --</option>` +
    myAlbums.map(a => `<option value="${a.id}">${a.title} (${a.date})</option>`).join("");

  const listBox = document.getElementById("fgOwnAlbumsContainer");
  if (myAlbums.length === 0) {
    listBox.innerHTML = `<p class="muted-text">Belum ada album. Buat album utama di form nomor 1 di atas.</p>`;
    return;
  }

  listBox.innerHTML = myAlbums.map(alb => {
    const sets = allSets.filter(s => s.albumId === alb.id);
    return `
      <div class="manage-album-item">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>${alb.title}</strong>
          <button type="button" class="btn-mini-del" onclick="deleteWholeAlbum('${alb.id}')">Hapus Album</button>
        </div>
        <div class="muted-text">${alb.date} &bull; ${sets.length} Sub-Folder Jam</div>
        ${sets.map(s => `
          <div class="manage-set-row">
            <span>📁 ${s.setName} (${(s.photos || []).length} foto)</span>
            <button type="button" class="btn-mini-del" onclick="deleteSingleSet('${s.id}')">Hapus</button>
          </div>
        `).join("")}
      </div>
    `;
  }).join("");
}

window.deleteSingleSet = async (setId) => {
  if (!confirm("Hapus sub-folder jam ini beserta fotonya?")) return;
  await deleteDoc(doc(db, "album_sets", setId));
  await loadCollectionsData();
  populateOwnAlbumsDropdown();
};

window.deleteWholeAlbum = async (albumId) => {
  if (!confirm("Hapus seluruh album ini?")) return;
  const sets = allSets.filter(s => s.albumId === albumId);
  for (const s of sets) {
    await deleteDoc(doc(db, "album_sets", s.id));
  }
  await deleteDoc(doc(db, "albums", albumId));
  await loadCollectionsData();
  populateOwnAlbumsDropdown();
};

// LOAD PUBLIC COLLECTIONS & USERS
async function loadCollectionsData() {
  const [usersSnap, albumsSnap, setsSnap] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(query(collection(db, "albums"), orderBy("createdAt", "desc"))),
    getDocs(query(collection(db, "album_sets"), orderBy("createdAt", "asc")))
  ]);

  allUsersMap = {};
  usersSnap.forEach(d => { allUsersMap[d.id] = { uid: d.id, ...d.data() }; });

  allAlbums = [];
  albumsSnap.forEach(d => { allAlbums.push({ id: d.id, ...d.data() }); });

  allSets = [];
  setsSnap.forEach(d => { allSets.push({ id: d.id, ...d.data() }); });

  filterCollections();
}

window.filterCollections = () => {
  const aiQuery = document.getElementById("searchAiInput").value.trim().toLowerCase();
  const metaQuery = document.getElementById("searchMetaInput").value.trim().toLowerCase();
  const grid = document.getElementById("albumsGrid");

  const filtered = allAlbums.filter(alb => {
    const metaMatch = !metaQuery ||
      (alb.title || "").toLowerCase().includes(metaQuery) ||
      (alb.date || "").toLowerCase().includes(metaQuery) ||
      (alb.fgBrand || "").toLowerCase().includes(metaQuery);

    if (!metaMatch) return false;
    if (!aiQuery) return true;

    const sets = allSets.filter(s => s.albumId === alb.id);
    return sets.some(s => (s.photos || []).some(p => (p.aiTags || "").toLowerCase().includes(aiQuery)));
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state">Tidak ada koleksi foto yang cocok dengan pencarian Anda.</div>`;
    return;
  }

  grid.innerHTML = filtered.map(alb => {
    const fg = allUsersMap[alb.fgUid] || {};
    const sets = allSets.filter(s => s.albumId === alb.id);
    const totalPhotos = sets.reduce((sum, s) => sum + (s.photos ? s.photos.length : 0), 0);
    const avatarSrc = fg.avatar || "app-icon.png";

    return `
      <div class="album-card" onclick="openAlbumDetail('${alb.id}')">
        <div class="album-cover-wrap">
          ${alb.coverPhoto ? `<img src="${alb.coverPhoto}" alt="${alb.title}">` : `<div class="album-cover-placeholder">${alb.title}</div>`}
          <span class="album-badge-count">${sets.length} Sesi &bull; ${totalPhotos} Foto</span>
        </div>
        <div class="album-body">
          <div class="album-fg-row">
            <img src="${avatarSrc}" alt="FG" class="album-fg-avatar">
            <span class="album-fg-name">${fg.brand || alb.fgBrand}</span>
          </div>
          <div class="album-title">${alb.title}</div>
          <div class="album-meta">${alb.date} &bull; Mulai Rp ${Number(alb.price || 20000).toLocaleString("id-ID")}</div>
        </div>
      </div>
    `;
  }).join("");
};

// PIXIESET ALBUM DETAIL VIEW
window.openAlbumDetail = (albumId) => {
  activeAlbumId = albumId;
  const alb = allAlbums.find(a => a.id === albumId);
  if (!alb) return;

  const fg = allUsersMap[alb.fgUid] || {};
  const sets = allSets.filter(s => s.albumId === albumId);

  document.getElementById("albumsGrid").classList.add("hidden");
  document.getElementById("albumDetailView").classList.remove("hidden");

  document.getElementById("albumDetailHeader").innerHTML = `
    <div class="album-fg-row">
      <img src="${fg.avatar || 'app-icon.png'}" class="album-fg-avatar">
      <span class="album-fg-name">${fg.brand || alb.fgBrand}</span>
    </div>
    <h2 style="font-size:22px; margin:4px 0;">${alb.title}</h2>
    <p class="muted-text">${alb.date} &bull; ${alb.note || ''}</p>
  `;

  if (sets.length === 0) {
    document.getElementById("setsTabsContainer").innerHTML = `<span class="muted-text">Belum ada sesi jam di album ini.</span>`;
    document.getElementById("photosMasonryGrid").innerHTML = "";
    return;
  }

  activeSetId = sets[0].id;
  renderSetsTabs(sets);
  renderPhotosInActiveSet();
};

window.closeAlbumDetail = () => {
  activeAlbumId = null;
  document.getElementById("albumDetailView").classList.add("hidden");
  document.getElementById("albumsGrid").classList.remove("hidden");
};

function renderSetsTabs(sets) {
  document.getElementById("setsTabsContainer").innerHTML = sets.map(s => `
    <button type="button" class="set-pill ${s.id === activeSetId ? 'active' : ''}" onclick="selectAlbumSet('${s.id}')">
      ${s.setName} (${(s.photos || []).length})
    </button>
  `).join("");
}

window.selectAlbumSet = (setId) => {
  activeSetId = setId;
  const sets = allSets.filter(s => s.albumId === activeAlbumId);
  renderSetsTabs(sets);
  renderPhotosInActiveSet();
};

function renderPhotosInActiveSet() {
  const alb = allAlbums.find(a => a.id === activeAlbumId);
  const currentSet = allSets.find(s => s.id === activeSetId);
  const fg = allUsersMap[alb.fgUid] || {};
  const waNumber = normalizeWa(fg.wa || alb.fgWa);
  const aiFilter = document.getElementById("searchAiInput").value.trim().toLowerCase();

  let photos = (currentSet && currentSet.photos) ? currentSet.photos : [];
  if (aiFilter) {
    photos = photos.filter(p => (p.aiTags || "").toLowerCase().includes(aiFilter));
  }

  const grid = document.getElementById("photosMasonryGrid");
  if (photos.length === 0) {
    grid.innerHTML = `<div class="empty-state">Tidak ada foto di sesi ini yang cocok dengan filter AI.</div>`;
    return;
  }

  grid.innerHTML = photos.map((p, idx) => {
    const msg = encodeURIComponent(`Halo ${fg.brand || alb.fgBrand}, saya mau tebus foto Full HD dari album "${alb.title}" (${currentSet.setName}) — File: ${p.name}`);
    const waLink = `https://wa.me/${waNumber}?text=${msg}`;
    return `
      <div class="photo-tile">
        <img src="${p.url}" alt="${p.name}" onclick="openLightbox('${p.url}', '${p.name}', '${currentSet.setName}', '${waLink}')">
        <div class="photo-tile-foot">
          <div class="photo-code">${p.name}</div>
          <div class="photo-ai-tag">AI: ${p.aiTags}</div>
          <a href="${waLink}" target="_blank" class="btn-tile-wa">Tebus HD (Rp ${Number(alb.price || 20000).toLocaleString("id-ID")})</a>
        </div>
      </div>
    `;
  }).join("");
}

// LIGHTBOX
window.openLightbox = (imgUrl, fileName, setName, waLink) => {
  document.getElementById("lightboxImg").src = imgUrl;
  document.getElementById("lightboxMeta").innerText = `${fileName} • ${setName}`;
  document.getElementById("lightboxWaBtn").href = waLink;
  document.getElementById("lightboxModal").classList.remove("hidden");
};

window.closeLightbox = (e) => {
  if (e.target.id === "lightboxModal") forceCloseLightbox();
};

window.forceCloseLightbox = () => {
  document.getElementById("lightboxModal").classList.add("hidden");
};

// PHOTOGRAPHERS DIRECTORY
async function renderPhotographersDirectory() {
  if (Object.keys(allUsersMap).length === 0) await loadCollectionsData();
  const fgList = Object.values(allUsersMap).filter(u => u.role === "fg" && u.status === "approved");
  const grid = document.getElementById("fgDirectoryGrid");

  if (fgList.length === 0) {
    grid.innerHTML = `<div class="empty-state">Belum ada fotografer terverifikasi.</div>`;
    return;
  }

  grid.innerHTML = fgList.map(fg => {
    const waNum = normalizeWa(fg.wa);
    const igClean = (fg.ig || "").replace("@", "").trim();
    return `
      <div class="fg-card">
        <div class="fg-card-top">
          <img src="${fg.avatar || 'app-icon.png'}" alt="${fg.brand}" class="fg-card-avatar">
          <div>
            <h3 style="font-size:16px;">${fg.brand}</h3>
            <span class="badge-pill">VERIFIED FG</span>
          </div>
        </div>
        <p class="fg-bio-text">${fg.bio || "Fotografer otomotif & Sunmori Indonesia."}</p>
        <div class="fg-links-row">
          <button type="button" class="fg-chip-link" onclick="filterByPhotographer('${fg.brand}')">Lihat Album</button>
          ${waNum ? `<a href="https://wa.me/${waNum}" target="_blank" class="fg-chip-link">WhatsApp</a>` : ""}
          ${igClean ? `<a href="https://instagram.com/${igClean}" target="_blank" class="fg-chip-link">Instagram</a>` : ""}
          ${fg.linkUrl ? `<a href="${fg.linkUrl}" target="_blank" class="fg-chip-link">${fg.linkLabel || "Tautan Bio"}</a>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

window.filterByPhotographer = (brandName) => {
  switchView("collections");
  document.getElementById("searchMetaInput").value = brandName;
  filterCollections();
};

// EDIT PROFILE & BIO
function fillProfileEditForm() {
  if (!currentProfile) return;
  document.getElementById("editAvatarPreview").src = currentProfile.avatar || "app-icon.png";
  document.getElementById("editBrandName").value = currentProfile.brand || "";
  document.getElementById("editWaNumber").value = currentProfile.wa || "";
  document.getElementById("editIgUsername").value = currentProfile.ig || "";
  document.getElementById("editBioText").value = currentProfile.bio || "";
  document.getElementById("editLinkLabel").value = currentProfile.linkLabel || "";
  document.getElementById("editLinkUrl").value = currentProfile.linkUrl || "";
}

window.previewNewAvatar = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const { dataUrl } = await compressImageFile(file, 300, 0.75);
  pendingAvatarBase64 = dataUrl;
  document.getElementById("editAvatarPreview").src = dataUrl;
};

window.saveFgProfile = async () => {
  if (!currentProfile) return;
  const updated = {
    brand: document.getElementById("editBrandName").value.trim() || currentProfile.brand,
    wa: normalizeWa(document.getElementById("editWaNumber").value),
    ig: document.getElementById("editIgUsername").value.trim().replace("@", ""),
    bio: document.getElementById("editBioText").value.trim(),
    linkLabel: document.getElementById("editLinkLabel").value.trim(),
    linkUrl: document.getElementById("editLinkUrl").value.trim()
  };
  if (pendingAvatarBase64) updated.avatar = pendingAvatarBase64;

  try {
    await setDoc(doc(db, "users", currentProfile.uid), updated, { merge: true });
    currentProfile = { ...currentProfile, ...updated };
    document.getElementById("dashDisplayName").innerText = currentProfile.brand;
    if (currentProfile.avatar) document.getElementById("dashAvatarImg").src = currentProfile.avatar;
    alert("Profil fotografer berhasil diperbarui!");
  } catch (e) {
    alert("Gagal menyimpan profil: " + e.message);
  }
};

// SUPER ADMIN USER MANAGEMENT
async function loadAdminUsersList() {
  const container = document.getElementById("adminUsersContainer");
  const snap = await getDocs(collection(db, "users"));
  let html = "";

  snap.forEach(d => {
    const u = d.data();
    if ((u.email || "").toLowerCase() === ADMIN_EMAIL.toLowerCase()) return;
    if (u.role !== "fg") return;

    html += `
      <div class="manage-album-item">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>${u.brand}</strong>
          <span class="badge-pill">${(u.status || "pending").toUpperCase()}</span>
        </div>
        <div class="muted-text">${u.email} &bull; WA: ${u.wa || "-"}</div>
        <div style="display:flex; gap:6px; margin-top:10px;">
          <button type="button" class="btn-success" style="margin:0; padding:7px; font-size:12px;" onclick="adminUpdateFgStatus('${d.id}', 'approved')">Setujui Akun</button>
          <button type="button" class="btn-ghost" style="margin:0; padding:7px; font-size:12px;" onclick="adminUpdateFgStatus('${d.id}', 'pending')">Tangguhkan</button>
          <button type="button" class="btn-danger" style="margin:0; padding:7px; font-size:12px;" onclick="adminDeleteFg('${d.id}')">Hapus</button>
        </div>
      </div>
    `;
  });

  container.innerHTML = html || `<p class="muted-text">Belum ada fotografer lain yang mendaftar.</p>`;
}

window.adminUpdateFgStatus = async (uid, status) => {
  await setDoc(doc(db, "users", uid), { status: status }, { merge: true });
  alert("Status akun fotografer diubah menjadi: " + status.toUpperCase());
  loadAdminUsersList();
};

window.adminDeleteFg = async (uid) => {
  if (!confirm("Hapus permanen akun fotografer ini?")) return;
  await deleteDoc(doc(db, "users", uid));
  loadAdminUsersList();
};

// INITIAL LOAD
loadCollectionsData();