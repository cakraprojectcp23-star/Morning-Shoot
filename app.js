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

let authRole = "rider";
let isRegister = false;
let currentUser = null;

let collectionsData = [];
let setsData = [];
let usersDirectory = {};

let activeReaderColId = null;
let activeReaderSetName = null;
let favoritesList = [];

let editingColId = null;
let editingSetName = null;
let newAvatarDataUrl = null;

// NAVIGATION
window.navTo = (page) => {
  document.querySelectorAll(".px-view").forEach(v => v.classList.add("hidden"));
  document.querySelectorAll(".px-nav-btn").forEach(b => b.classList.remove("active"));

  document.getElementById("view-" + page).classList.remove("hidden");
  const navBtn = document.getElementById("menu-" + page);
  if (navBtn) navBtn.classList.add("active");

  if (page === "galleries") {
    loadAllGalleryData();
  } else if (page === "photographers") {
    renderPhotographersPage();
  } else if (page === "studio" && currentUser) {
    renderMyCollections();
  }
};

// AUTH CONTROLS
window.setAuthRole = (role) => {
  authRole = role;
  document.getElementById("tabRoleRider").classList.toggle("active", role === "rider");
  document.getElementById("tabRoleFg").classList.toggle("active", role === "fg");
  refreshAuthUi();
};

window.toggleRegMode = () => {
  isRegister = !isRegister;
  document.getElementById("authRegFields").classList.toggle("hidden", !isRegister);
  refreshAuthUi();
};

function refreshAuthUi() {
  const isFg = authRole === "fg";
  document.getElementById("authFgFields").classList.toggle("hidden", !(isRegister && isFg));
  document.getElementById("authNameLabel").innerText = isFg ? "Nama Studio / Brand Fotografi" : "Nama Lengkap";
  document.getElementById("authFormTitle").innerText = (isRegister ? "Daftar " : "Masuk sebagai ") + (isFg ? "Photographer (FG)" : "Riders");
  document.getElementById("btnDoAuth").innerText = isRegister ? "Create Account" : "Sign In";
  document.getElementById("btnToggleReg").innerText = isRegister ? "Sudah punya akun? Sign In" : "Belum punya akun? Daftar sekarang";
}

function formatWa(raw) {
  let s = String(raw || "").replace(/[^0-9]/g, "");
  if (s.startsWith("0")) s = "62" + s.slice(1);
  return s;
}

window.processAuth = async () => {
  const email = document.getElementById("inputAuthEmail").value.trim();
  const pass = document.getElementById("inputAuthPass").value.trim();
  if (!email || !pass) return alert("Email dan password wajib diisi.");

  const btn = document.getElementById("btnDoAuth");
  btn.disabled = true;
  btn.innerText = "Please wait...";

  try {
    if (isRegister) {
      const name = document.getElementById("inputRegName").value.trim();
      if (!name) throw new Error("Nama wajib diisi.");

      const isAdmin = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      const role = isAdmin ? "fg" : authRole;
      let wa = "";

      if (role === "fg") {
        wa = formatWa(document.getElementById("inputRegWa").value);
        if (!wa) throw new Error("Nomor WhatsApp wajib diisi untuk fotografer.");
      }

      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await setDoc(doc(db, "users", cred.user.uid), {
        role: role,
        brand: name,
        wa: wa,
        email: email,
        ig: "",
        bio: "",
        linkTitle: "",
        linkUrl: "",
        avatar: "",
        status: (role === "rider" || isAdmin) ? "approved" : "pending",
        createdAt: Date.now()
      });
      alert(isAdmin ? "Akun Administrator aktif!" : (role === "fg" ? "Pendaftaran berhasil. Menunggu persetujuan Administrator Cakra Hikari." : "Akun Riders berhasil dibuat!"));
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
  } catch (err) {
    alert("Gagal: " + err.message);
  } finally {
    btn.disabled = false;
    refreshAuthUi();
  }
};

window.doLogout = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentUser = null;
    document.getElementById("studioAuthCard").classList.remove("hidden");
    document.getElementById("studioWorkspace").classList.add("hidden");
    return;
  }

  document.getElementById("studioAuthCard").classList.add("hidden");
  document.getElementById("studioWorkspace").classList.remove("hidden");

  const snap = await getDoc(doc(db, "users", user.uid));
  const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  if (snap.exists()) {
    currentUser = { uid: user.uid, ...snap.data() };
    if (isAdmin && (currentUser.status !== "approved" || currentUser.role !== "fg")) {
      currentUser.status = "approved";
      currentUser.role = "fg";
      await setDoc(doc(db, "users", user.uid), { status: "approved", role: "fg" }, { merge: true });
    }
    if (currentUser.wa && currentUser.wa.startsWith("0")) {
      currentUser.wa = formatWa(currentUser.wa);
      await setDoc(doc(db, "users", user.uid), { wa: currentUser.wa }, { merge: true });
    }
  } else {
    currentUser = {
      uid: user.uid,
      role: isAdmin ? "fg" : "rider",
      brand: isAdmin ? "MORNING SHOOT" : user.email.split("@")[0],
      email: user.email,
      wa: "",
      status: "approved"
    };
    await setDoc(doc(db, "users", user.uid), currentUser);
  }

  document.getElementById("studioUserName").innerText = currentUser.brand || currentUser.email;
  document.getElementById("studioUserAvatar").src = currentUser.avatar || "app-icon.png";

  const isRider = currentUser.role === "rider" && !isAdmin;
  const isApprovedFg = (currentUser.role === "fg" && currentUser.status === "approved") || isAdmin;

  document.getElementById("studioUserBadge").innerText = isAdmin ? "ADMIN" : (isRider ? "RIDERS" : (isApprovedFg ? "VERIFIED FG" : "PENDING"));

  document.getElementById("riderDashboardPane").classList.toggle("hidden", !isRider);
  document.getElementById("pendingFgPane").classList.toggle("hidden", isRider || isApprovedFg);
  document.getElementById("fgWorkspacePane").classList.toggle("hidden", !isApprovedFg);
  document.getElementById("stMenuAdmin").classList.toggle("hidden", !isAdmin);

  if (isApprovedFg) {
    loadProfileFormFields();
    await loadAllGalleryData();
    switchStudioView("collections");
  }
});

// STUDIO SUB-VIEWS
window.switchStudioView = (v) => {
  document.getElementById("stViewCollections").classList.toggle("hidden", v !== "collections");
  document.getElementById("stViewCollectionEditor").classList.toggle("hidden", v !== "editor");
  document.getElementById("stViewProfile").classList.toggle("hidden", v !== "profile");
  document.getElementById("stViewAdmin").classList.toggle("hidden", v !== "admin");

  document.getElementById("stMenuCollections").classList.toggle("active", v === "collections" || v === "editor");
  document.getElementById("stMenuProfile").classList.toggle("active", v === "profile");
  document.getElementById("stMenuAdmin").classList.toggle("active", v === "admin");

  if (v === "collections") renderMyCollections();
  if (v === "admin") renderAdminFgList();
};

// NEW COLLECTION MODAL
window.openNewCollectionModal = () => {
  document.getElementById("newCollectionModal").classList.remove("hidden");
};
window.closeNewCollectionModal = () => {
  document.getElementById("newCollectionModal").classList.add("hidden");
};

window.createCollectionSubmit = async () => {
  const title = document.getElementById("colTitleInput").value.trim();
  const dateVal = document.getElementById("colDateInput").value;
  const price = Number(document.getElementById("colPriceInput").value || 20000);
  const firstSet = document.getElementById("colFirstSetInput").value.trim() || "Sesi Utama";

  if (!title || !dateVal) return alert("Judul koleksi dan tanggal wajib diisi.");
  if (price < 20000) return alert("Harga per foto HD minimal Rp 20.000.");

  try {
    const docRef = await addDoc(collection(db, "albums"), {
      fgUid: currentUser.uid,
      fgBrand: currentUser.brand,
      fgWa: currentUser.wa,
      title: title,
      date: dateVal,
      price: price,
      setsOrder: [firstSet],
      coverPhoto: "",
      createdAt: Date.now()
    });

    closeNewCollectionModal();
    document.getElementById("colTitleInput").value = "";
    await loadAllGalleryData();
    openCollectionEditor(docRef.id, firstSet);
  } catch (err) {
    alert("Gagal membuat koleksi: " + err.message);
  }
};

function renderMyCollections() {
  if (!currentUser) return;
  const mine = collectionsData.filter(c => c.fgUid === currentUser.uid);
  const grid = document.getElementById("myCollectionsGrid");

  if (mine.length === 0) {
    grid.innerHTML = `<div class="px-empty">Belum ada Collection. Klik <strong>+ New Collection</strong> untuk mulai mengunggah foto.</div>`;
    return;
  }

  grid.innerHTML = mine.map(c => {
    const colSets = setsData.filter(s => s.albumId === c.id);
    const totalPhotos = colSets.reduce((acc, s) => acc + (s.photos ? s.photos.length : 0), 0);
    return `
      <div class="px-col-card" onclick="openCollectionEditor('${c.id}')">
        <div class="px-col-cover">
          ${c.coverPhoto ? `<img src="${c.coverPhoto}" alt="${c.title}">` : `<div class="px-col-placeholder">NO COVER PHOTO YET</div>`}
        </div>
        <div class="px-col-meta-top">
          <span>${c.date}</span>
          <span>${totalPhotos} PHOTOS</span>
        </div>
        <div class="px-col-title">${c.title}</div>
      </div>
    `;
  }).join("");
}

// PIXIESET COLLECTION EDITOR (SETS & PHOTO BATCH UPLOAD)
window.openCollectionEditor = (colId, preselectSet = null) => {
  editingColId = colId;
  const col = collectionsData.find(c => c.id === colId);
  if (!col) return;

  const setsList = getOrderedSetNames(col);
  editingSetName = preselectSet || setsList[0] || "Sesi Utama";

  document.getElementById("editorCollectionTitle").innerText = col.title;
  switchStudioView("editor");
  renderEditorSidebarAndGrid();
};

function getOrderedSetNames(col) {
  const fromDoc = Array.isArray(col.setsOrder) ? [...col.setsOrder] : [];
  const fromChunks = setsData.filter(s => s.albumId === col.id).map(s => s.baseSetName || s.setName);
  fromChunks.forEach(name => {
    if (name && !fromDoc.includes(name)) fromDoc.push(name);
  });
  return fromDoc.length > 0 ? fromDoc : ["Sesi Utama"];
}

window.promptAddNewSet = async () => {
  const newName = prompt("Masukkan nama Set / Sesi Jam baru (contoh: Sesi 08.00 - 09.00 WIB):");
  if (!newName || !newName.trim()) return;

  const cleanName = newName.trim();
  const col = collectionsData.find(c => c.id === editingColId);
  const updatedSets = getOrderedSetNames(col);
  if (!updatedSets.includes(cleanName)) {
    updatedSets.push(cleanName);
    await updateDoc(doc(db, "albums", editingColId), { setsOrder: updatedSets });
    col.setsOrder = updatedSets;
  }
  editingSetName = cleanName;
  renderEditorSidebarAndGrid();
};

window.selectEditorSet = (setName) => {
  editingSetName = setName;
  renderEditorSidebarAndGrid();
};

function renderEditorSidebarAndGrid() {
  const col = collectionsData.find(c => c.id === editingColId);
  const setNames = getOrderedSetNames(col);

  document.getElementById("editorSetsList").innerHTML = setNames.map(name => {
    const count = getPhotosForSet(editingColId, name).length;
    return `
      <div class="px-set-item ${name === editingSetName ? 'active' : ''}" onclick="selectEditorSet('${name.replace(/'/g, "\'")}')">
        <span>${name}</span>
        <span class="px-muted">${count}</span>
      </div>
    `;
  }).join("");

  document.getElementById("editorActiveSetLabel").innerText = `Active Set: ${editingSetName}`;

  const photos = getPhotosForSet(editingColId, editingSetName);
  const grid = document.getElementById("editorPhotosGrid");

  if (photos.length === 0) {
    grid.innerHTML = `<div class="px-empty">Set ini masih kosong. Tap <strong>+ Add Photos</strong> di kanan atas untuk memilih banyak foto dari galeri HP (tanpa watermark tambahan dari web).</div>`;
    return;
  }

  grid.innerHTML = photos.map((p, idx) => `
    <div class="px-ed-photo">
      <img src="${p.url}" alt="${p.name}">
      <div class="px-ed-photo-bar">
        <button type="button" onclick="setCollectionCover('${p.chunkId}', ${p.indexInChunk})">Set Cover</button>
        <button type="button" style="color:#dc2626;" onclick="removeSinglePhoto('${p.chunkId}', ${p.indexInChunk})">Hapus</button>
      </div>
    </div>
  `).join("");
}

function getPhotosForSet(colId, setName) {
  const chunks = setsData.filter(s => s.albumId === colId && (s.baseSetName || s.setName) === setName);
  const result = [];
  chunks.forEach(ch => {
    (ch.photos || []).forEach((p, idx) => {
      result.push({ ...p, chunkId: ch.id, indexInChunk: idx });
    });
  });
  return result;
}

// IMAGE COMPRESSION (NO WATERMARK) & LOCAL AI TAGGER
function processImageClean(file, maxW = 1024, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxW) {
          h = Math.round((h * maxW) / w);
          w = maxW;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);

        // Quick AI color detection
        const sample = ctx.getImageData(Math.floor(w * 0.25), Math.floor(h * 0.25), Math.floor(w * 0.5), Math.floor(h * 0.5)).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < sample.length; i += 40) {
          r += sample[i]; g += sample[i + 1]; b += sample[i + 2]; n++;
        }
        r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
        let color = "Hitam Gelap";
        if (r > 180 && g > 180 && b > 180) color = "Putih Silver";
        else if (r > 150 && g < 90 && b < 90) color = "Merah";
        else if (b > 140 && r < 100) color = "Biru";
        else if (g > 140 && r < 110) color = "Hijau";
        else if (r > 180 && g > 140 && b < 90) color = "Kuning Oranye";

        const cleanFileName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
        resolve({
          url: canvas.toDataURL("image/jpeg", quality),
          aiTags: `${color} ${cleanFileName}`
        });
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

window.handleBatchPhotoUpload = async (event) => {
  const files = event.target.files;
  if (!files || files.length === 0 || !editingColId) return;

  const statusBox = document.getElementById("editorUploadStatus");
  statusBox.classList.remove("hidden");

  try {
    let batch = [];
    let batchBytes = 0;
    let firstPhotoUrl = "";

    for (let i = 0; i < files.length; i++) {
      statusBox.innerText = `Uploading ${i + 1} of ${files.length} photos to "${editingSetName}"...`;
      const processed = await processImageClean(files[i], 1000, 0.72);
      if (!firstPhotoUrl) firstPhotoUrl = processed.url;

      const item = {
        name: files[i].name,
        url: processed.url,
        aiTags: processed.aiTags
      };

      const size = JSON.stringify(item).length;
      if (batchBytes + size > 650000 && batch.length > 0) {
        await addDoc(collection(db, "album_sets"), {
          albumId: editingColId,
          fgUid: currentUser.uid,
          baseSetName: editingSetName,
          setName: editingSetName,
          photos: batch,
          createdAt: Date.now() + i
        });
        batch = [];
        batchBytes = 0;
      }
      batch.push(item);
      batchBytes += size;
    }

    if (batch.length > 0) {
      await addDoc(collection(db, "album_sets"), {
        albumId: editingColId,
        fgUid: currentUser.uid,
        baseSetName: editingSetName,
        setName: editingSetName,
        photos: batch,
        createdAt: Date.now() + files.length
      });
    }

    const col = collectionsData.find(c => c.id === editingColId);
    if (col && !col.coverPhoto && firstPhotoUrl) {
      await updateDoc(doc(db, "albums", editingColId), { coverPhoto: firstPhotoUrl });
    }

    event.target.value = "";
    await loadAllGalleryData();
    renderEditorSidebarAndGrid();
  } catch (err) {
    alert("Upload gagal: " + err.message);
  } finally {
    statusBox.classList.add("hidden");
  }
};

window.setCollectionCover = async (chunkId, idx) => {
  const chunk = setsData.find(s => s.id === chunkId);
  if (!chunk || !chunk.photos[idx]) return;
  const url = chunk.photos[idx].url;
  await updateDoc(doc(db, "albums", editingColId), { coverPhoto: url });
  const col = collectionsData.find(c => c.id === editingColId);
  if (col) col.coverPhoto = url;
  alert("Sampul utama (Cover) Collection berhasil diperbarui!");
};

window.removeSinglePhoto = async (chunkId, idx) => {
  if (!confirm("Hapus foto ini?")) return;
  const chunk = setsData.find(s => s.id === chunkId);
  if (!chunk) return;
  const updated = [...chunk.photos];
  updated.splice(idx, 1);
  if (updated.length === 0) {
    await deleteDoc(doc(db, "album_sets", chunkId));
  } else {
    await updateDoc(doc(db, "album_sets", chunkId), { photos: updated });
  }
  await loadAllGalleryData();
  renderEditorSidebarAndGrid();
};

window.deleteCurrentCollection = async () => {
  if (!confirm("Hapus seluruh Collection ini beserta semua Set dan fotonya?")) return;
  const related = setsData.filter(s => s.albumId === editingColId);
  for (const r of related) {
    await deleteDoc(doc(db, "album_sets", r.id));
  }
  await deleteDoc(doc(db, "albums", editingColId));
  await loadAllGalleryData();
  switchStudioView("collections");
};

// =========================================================
// PUBLIC CLIENT GALLERY & READER (PIXIESET EXPERIENCE)
// =========================================================
async function loadAllGalleryData() {
  const [uSnap, aSnap, sSnap] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(query(collection(db, "albums"), orderBy("createdAt", "desc"))),
    getDocs(query(collection(db, "album_sets"), orderBy("createdAt", "asc")))
  ]);

  usersDirectory = {};
  uSnap.forEach(d => { usersDirectory[d.id] = { uid: d.id, ...d.data() }; });

  collectionsData = [];
  aSnap.forEach(d => { collectionsData.push({ id: d.id, ...d.data() }); });

  setsData = [];
  sSnap.forEach(d => { setsData.push({ id: d.id, ...d.data() }); });

  renderPublicGalleries();
}

window.renderPublicGalleries = () => {
  const q = (document.getElementById("globalSearchInput").value || "").trim().toLowerCase();
  const grid = document.getElementById("publicCollectionsGrid");

  const filtered = collectionsData.filter(col => {
    if (!q) return true;
    const metaHit = (col.title || "").toLowerCase().includes(q) ||
      (col.date || "").toLowerCase().includes(q) ||
      (col.fgBrand || "").toLowerCase().includes(q);
    if (metaHit) return true;

    const colSets = setsData.filter(s => s.albumId === col.id);
    return colSets.some(s => (s.photos || []).some(p => (p.aiTags || "").toLowerCase().includes(q)));
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="px-empty">Belum ada koleksi galeri yang sesuai dengan pencarian Anda.</div>`;
    return;
  }

  grid.innerHTML = filtered.map(col => {
    const fg = usersDirectory[col.fgUid] || {};
    const colSets = setsData.filter(s => s.albumId === col.id);
    const total = colSets.reduce((sum, s) => sum + (s.photos ? s.photos.length : 0), 0);

    return `
      <div class="px-col-card" onclick="openClientReader('${col.id}')">
        <div class="px-col-cover">
          ${col.coverPhoto ? `<img src="${col.coverPhoto}" alt="${col.title}">` : `<div class="px-col-placeholder">${col.title}</div>`}
        </div>
        <div class="px-col-meta-top">
          <span>${fg.brand || col.fgBrand}</span>
          <span>${col.date} &bull; ${total} PHOTOS</span>
        </div>
        <div class="px-col-title">${col.title}</div>
      </div>
    `;
  }).join("");
};

window.openClientReader = (colId) => {
  activeReaderColId = colId;
  favoritesList = [];
  updateFavBadge();

  const col = collectionsData.find(c => c.id === colId);
  if (!col) return;

  const fg = usersDirectory[col.fgUid] || {};
  const setNames = getOrderedSetNames(col);
  activeReaderSetName = setNames[0] || "Sesi Utama";

  document.getElementById("view-galleries").classList.add("hidden");
  document.getElementById("view-client-reader").classList.remove("hidden");

  const hero = document.getElementById("readerHeroCover");
  hero.style.backgroundImage = col.coverPhoto ? `url('${col.coverPhoto}')` : "none";

  document.getElementById("readerFgLabel").innerText = fg.brand || col.fgBrand;
  document.getElementById("readerAlbumTitle").innerText = col.title;
  document.getElementById("readerAlbumDate").innerText = `${col.date} • HD FILE RP ${Number(col.price || 20000).toLocaleString("id-ID")}`;

  renderReaderSetsBar(setNames);
  renderReaderPhotos();
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.closeClientReader = () => {
  document.getElementById("view-client-reader").classList.add("hidden");
  document.getElementById("view-galleries").classList.remove("hidden");
};

window.scrollToGalleryGrid = () => {
  document.getElementById("galleryGridAnchor").scrollIntoView({ behavior: "smooth" });
};

function renderReaderSetsBar(setNames) {
  document.getElementById("readerSetsBar").innerHTML = setNames.map(name => `
    <button type="button" class="px-set-tab ${name === activeReaderSetName ? 'active' : ''}" onclick="switchReaderSet('${name.replace(/'/g, "\'")}')">
      ${name}
    </button>
  `).join("");
}

window.switchReaderSet = (setName) => {
  activeReaderSetName = setName;
  const col = collectionsData.find(c => c.id === activeReaderColId);
  renderReaderSetsBar(getOrderedSetNames(col));
  renderReaderPhotos();
};

window.renderReaderPhotos = () => {
  const col = collectionsData.find(c => c.id === activeReaderColId);
  if (!col) return;

  const fg = usersDirectory[col.fgUid] || {};
  const waNum = formatWa(fg.wa || col.fgWa);
  const filterQ = (document.getElementById("readerFilterInput").value || "").trim().toLowerCase();

  let photos = getPhotosForSet(activeReaderColId, activeReaderSetName);
  if (filterQ) {
    photos = photos.filter(p => (p.aiTags || "").toLowerCase().includes(filterQ) || (p.name || "").toLowerCase().includes(filterQ));
  }

  const grid = document.getElementById("readerPhotosGrid");
  if (photos.length === 0) {
    grid.innerHTML = `<div class="px-empty">Tidak ada foto pada sesi jam ini.</div>`;
    return;
  }

  grid.innerHTML = photos.map(p => {
    const isLiked = favoritesList.some(f => f.name === p.name && f.set === activeReaderSetName);
    const waText = encodeURIComponent(`Halo ${fg.brand || col.fgBrand}, saya mau tebus foto Full HD dari "${col.title}" (${activeReaderSetName}) — File: ${p.name}`);
    const waUrl = `https://wa.me/${waNum}?text=${waText}`;

    return `
      <div class="px-photo-card">
        <img src="${p.url}" alt="${p.name}" onclick="openPxLightbox('${p.url}', '${p.name}', '${waUrl}')">
        <div class="px-photo-overlay-actions">
          <button type="button" class="px-icon-circle ${isLiked ? 'liked' : ''}" onclick="togglePhotoFavorite('${p.name.replace(/'/g, "\'")}')">
            ${isLiked ? '♥' : '♡'}
          </button>
        </div>
        <div class="px-photo-caption">
          <span class="px-photo-name">${p.name}</span>
          <a href="${waUrl}" target="_blank" class="px-photo-wa-link">Order HD</a>
        </div>
      </div>
    `;
  }).join("");
};

// FAVORITES SELECTION SYSTEM (PIXIESET STYLE)
window.togglePhotoFavorite = (fileName) => {
  const idx = favoritesList.findIndex(f => f.name === fileName && f.set === activeReaderSetName);
  if (idx >= 0) {
    favoritesList.splice(idx, 1);
  } else {
    favoritesList.push({ name: fileName, set: activeReaderSetName });
  }
  updateFavBadge();
  renderReaderPhotos();
};

function updateFavBadge() {
  document.getElementById("favCountBadge").innerText = favoritesList.length;
}

window.openFavoritesModal = () => {
  const col = collectionsData.find(c => c.id === activeReaderColId);
  const fg = usersDirectory[col.fgUid] || {};
  const waNum = formatWa(fg.wa || col.fgWa);
  const listEl = document.getElementById("favoritesListContainer");

  if (favoritesList.length === 0) {
    listEl.innerHTML = `<p class="px-muted" style="padding:16px 0;">Belum ada foto yang ditandai ikon hati (♡).</p>`;
    document.getElementById("btnSendAllFavWa").href = `https://wa.me/${waNum}`;
  } else {
    const totalRp = favoritesList.length * Number(col.price || 20000);
    listEl.innerHTML = favoritesList.map((f, i) => `
      <div class="px-fav-row">
        <span><strong>${i + 1}. ${f.name}</strong> (${f.set})</span>
        <button type="button" style="border:none; background:transparent; color:#dc2626; cursor:pointer;" onclick="removeFavItem(${i})">Hapus</button>
      </div>
    `).join("") + `<p style="margin-top:12px; font-weight:700; font-size:13px;">Estimasi Total (${favoritesList.length} foto): Rp ${totalRp.toLocaleString("id-ID")}</p>`;

    const lines = favoritesList.map((f, i) => `${i + 1}. ${f.name} [${f.set}]`).join("
");
    const msg = encodeURIComponent(`Halo ${fg.brand || col.fgBrand}, saya mau tebus ${favoritesList.length} foto Full HD dari "${col.title}":

${lines}`);
    document.getElementById("btnSendAllFavWa").href = `https://wa.me/${waNum}?text=${msg}`;
  }

  document.getElementById("favoritesModal").classList.remove("hidden");
};

window.removeFavItem = (index) => {
  favoritesList.splice(index, 1);
  updateFavBadge();
  renderReaderPhotos();
  openFavoritesModal();
};

window.closeFavoritesModal = () => {
  document.getElementById("favoritesModal").classList.add("hidden");
};

// LIGHTBOX
window.openPxLightbox = (url, caption, waUrl) => {
  document.getElementById("pxLbImg").src = url;
  document.getElementById("pxLbCaption").innerText = caption;
  document.getElementById("pxLbOrderBtn").href = waUrl;
  document.getElementById("pxLightbox").classList.remove("hidden");
};

window.closePxLightbox = () => {
  document.getElementById("pxLightbox").classList.add("hidden");
};

// PHOTOGRAPHERS DIRECTORY
async function renderPhotographersPage() {
  if (Object.keys(usersDirectory).length === 0) await loadAllGalleryData();
  const list = Object.values(usersDirectory).filter(u => u.role === "fg" && u.status === "approved");
  const grid = document.getElementById("photographersListGrid");

  if (list.length === 0) {
    grid.innerHTML = `<div class="px-empty">Belum ada fotografer terverifikasi.</div>`;
    return;
  }

  grid.innerHTML = list.map(fg => {
    const wa = formatWa(fg.wa);
    const ig = (fg.ig || "").replace("@", "").trim();
    return `
      <div class="px-fg-box">
        <img src="${fg.avatar || 'app-icon.png'}" alt="${fg.brand}">
        <h3>${fg.brand}</h3>
        <p class="px-fg-bio">${fg.bio || "Fotografer Otomotif Indonesia."}</p>
        <div class="px-fg-actions">
          <button type="button" class="px-tag-btn" onclick="filterGalleryByFg('${fg.brand}')">Collections</button>
          ${wa ? `<a href="https://wa.me/${wa}" target="_blank" class="px-tag-btn">WhatsApp</a>` : ""}
          ${ig ? `<a href="https://instagram.com/${ig}" target="_blank" class="px-tag-btn">Instagram</a>` : ""}
          ${fg.linkUrl ? `<a href="${fg.linkUrl}" target="_blank" class="px-tag-btn">${fg.linkTitle || "Link"}</a>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

window.filterGalleryByFg = (brand) => {
  navTo("galleries");
  document.getElementById("globalSearchInput").value = brand;
  renderPublicGalleries();
};

// PROFILE SETTINGS
function loadProfileFormFields() {
  if (!currentUser) return;
  document.getElementById("profAvatarPreview").src = currentUser.avatar || "app-icon.png";
  document.getElementById("profBrand").value = currentUser.brand || "";
  document.getElementById("profWa").value = currentUser.wa || "";
  document.getElementById("profIg").value = currentUser.ig || "";
  document.getElementById("profBio").value = currentUser.bio || "";
  document.getElementById("profLinkTitle").value = currentUser.linkTitle || "";
  document.getElementById("profLinkUrl").value = currentUser.linkUrl || "";
}

window.handleAvatarSelect = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const res = await processImageClean(file, 320, 0.78);
  newAvatarDataUrl = res.url;
  document.getElementById("profAvatarPreview").src = res.url;
};

window.saveStudioProfile = async () => {
  if (!currentUser) return;
  const data = {
    brand: document.getElementById("profBrand").value.trim() || currentUser.brand,
    wa: formatWa(document.getElementById("profWa").value),
    ig: document.getElementById("profIg").value.trim().replace("@", ""),
    bio: document.getElementById("profBio").value.trim(),
    linkTitle: document.getElementById("profLinkTitle").value.trim(),
    linkUrl: document.getElementById("profLinkUrl").value.trim()
  };
  if (newAvatarDataUrl) data.avatar = newAvatarDataUrl;

  await setDoc(doc(db, "users", currentUser.uid), data, { merge: true });
  currentUser = { ...currentUser, ...data };
  document.getElementById("studioUserName").innerText = currentUser.brand;
  if (currentUser.avatar) document.getElementById("studioUserAvatar").src = currentUser.avatar;
  alert("Profil berhasil disimpan!");
};

// SUPER ADMIN PANEL
async function renderAdminFgList() {
  const box = document.getElementById("adminFgList");
  const snap = await getDocs(collection(db, "users"));
  let html = "";

  snap.forEach(d => {
    const u = d.data();
    if ((u.email || "").toLowerCase() === ADMIN_EMAIL.toLowerCase()) return;
    if (u.role !== "fg") return;

    html += `
      <div class="px-admin-row">
        <div>
          <strong>${u.brand}</strong> <span class="px-status-tag">${(u.status || "pending").toUpperCase()}</span>
          <div class="px-muted" style="font-size:12px;">${u.email} &bull; WA: ${u.wa || "-"}</div>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="px-btn-dark px-btn-sm" onclick="setFgApproval('${d.id}', 'approved')">Approve</button>
          <button type="button" class="px-btn-outline" onclick="setFgApproval('${d.id}', 'pending')">Suspend</button>
          <button type="button" class="px-btn-outline" style="color:#dc2626;" onclick="deleteFgAccount('${d.id}')">Delete</button>
        </div>
      </div>
    `;
  });

  box.innerHTML = html || `<p class="px-muted">Belum ada fotografer lain yang mendaftar.</p>`;
}

window.setFgApproval = async (uid, status) => {
  await setDoc(doc(db, "users", uid), { status: status }, { merge: true });
  alert("Status akun diperbarui menjadi: " + status.toUpperCase());
  renderAdminFgList();
};

window.deleteFgAccount = async (uid) => {
  if (!confirm("Hapus permanen akun fotografer ini?")) return;
  await deleteDoc(doc(db, "users", uid));
  renderAdminFgList();
};

// STARTUP
loadAllGalleryData();