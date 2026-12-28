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
// EMAIL SUPER ADMIN UTAMA (CAKRA HIKARI)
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

// Otomatis ubah awalan 08 menjadi 628 untuk link WhatsApp
function formatWaNumber(wa) {
  let clean = String(wa || "").replace(/[^0-9]/g, "");
  if (clean.startsWith("0")) {
    clean = "62" + clean.slice(1);
  }
  return clean;
}

// PENGATURAN TEMA (DARK / RACING / LIGHT)
window.setTheme = (themeName) => {
  document.documentElement.setAttribute("data-theme", themeName);
  localStorage.setItem("morning_ride_theme", themeName);
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-set-theme") === themeName);
  });
};

const savedTheme = localStorage.getItem("morning_ride_theme") || "dark";
window.setTheme(savedTheme);

// NAVIGASI TAB
window.switchTab = (tab) => {
  document.getElementById("catalogSection").classList.toggle("hidden", tab !== "catalog");
  document.getElementById("fgSection").classList.toggle("hidden", tab !== "fg");
  document.getElementById("tabCatalogBtn").classList.toggle("active", tab === "catalog");
  document.getElementById("tabFgBtn").classList.toggle("active", tab === "fg");
};

// TOGGLE LOGIN / DAFTAR FG BARU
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

// PROSES LOGIN & REGISTER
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
      if (!brand || !waRaw) {
        btn.innerText = oldText;
        btn.disabled = false;
        return alert("Nama Brand dan Nomor WA wajib diisi!");
      }

      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const isSuperAdmin = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

      await setDoc(doc(db, "users", cred.user.uid), {
        brand: brand,
        wa: formatWaNumber(waRaw),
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

// PANTAU STATUS LOGIN PENGGUNA
onAuthStateChanged(auth, async (user) => {
  if (user) {
    document.getElementById("authBox").classList.add("hidden");
    document.getElementById("dashboardBox").classList.remove("hidden");

    const userRef = doc(db, "users", user.uid);
    const userDoc = await getDoc(userRef);

    if (userDoc.exists()) {
      let data = userDoc.data();
      const isSuperAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      const fixedWa = formatWaNumber(data.wa);

      // Auto-upgrade status & format WA Admin jika sebelumnya masih pending / 08xxx
      if ((isSuperAdmin && data.status !== "approved") || data.wa !== fixedWa) {
        data.status = isSuperAdmin ? "approved" : data.status;
        data.wa = fixedWa;
        await updateDoc(userRef, {
          status: data.status,
          wa: fixedWa
        });
      }

      currentUserData = { uid: user.uid, ...data };
      document.getElementById("dashBrandName").innerText = currentUserData.brand;

      const badge = document.getElementById("dashStatusBadge");
      badge.innerText = currentUserData.status.toUpperCase();
      badge.className =
        currentUserData.status === "approved" ? "status-approved" : "status-pending";

      const isApproved = currentUserData.status === "approved";
      document.getElementById("pendingNotice").classList.toggle("hidden", isApproved);
      document.getElementById("uploadPostBox").classList.toggle("hidden", !isApproved);

      if (isSuperAdmin) {
        document.getElementById("adminPanelBox").classList.remove("hidden");
        loadAllUsersForAdmin();
      } else {
        document.getElementById("adminPanelBox").classList.add("hidden");
      }
      renderPosts(allPostsCache);
    }
  } else {
    document.getElementById("authBox").classList.remove("hidden");
    document.getElementById("dashboardBox").classList.add("hidden");
    currentUserData = null;
    renderPosts(allPostsCache);
  }
});

// POSTING LINK GOOGLE DRIVE KE KATALOG
window.publishPost = async () => {
  const title = document.getElementById("postTitle").value.trim();
  const drive = document.getElementById("postDrive").value.trim();
  const price = document.getElementById("postPrice").value.trim();

  if (!title || !drive || !price) return alert("Semua kolom wajib diisi!");

  try {
    await addDoc(collection(db, "posts"), {
      fgUid: currentUserData.uid,
      fgBrand: currentUserData.brand,
      fgWa: formatWaNumber(currentUserData.wa),
      title: title,
      driveLink: drive,
      priceList: price,
      createdAt: Date.now()
    });
    alert("Berhasil ditayangkan ke halaman depan!");
    document.getElementById("postTitle").value = "";
    document.getElementById("postDrive").value = "";
    document.getElementById("postPrice").value = "";
    loadPublicPosts();
  } catch (err) {
    alert("Gagal posting: " + err.message);
  }
};

// MUAT KATALOG PUBLIK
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
    listEl.innerHTML = "<p class='muted-text'>Belum ada foto yang diposting.</p>";
  }
}

function renderPosts(posts) {
  const listEl = document.getElementById("postsList");
  if (!posts.length) {
    listEl.innerHTML = "<p class='muted-text'>Belum ada jadwal foto yang ditemukan.</p>";
    return;
  }

  let html = "";
  posts.forEach((p) => {
    const waNum = formatWaNumber(p.fgWa);
    const waText = encodeURIComponent(
      `Halo ${p.fgBrand}, saya mau order foto Sunmori (${p.title}). Kode foto: `
    );
    const canDelete =
      currentUserData &&
      (currentUserData.uid === p.fgUid ||
        currentUserData.email.toLowerCase() === ADMIN_EMAIL.toLowerCase());

    html += `
      <div class="post-card">
        <div class="post-fg">${p.fgBrand}</div>
        <div class="post-title">${p.title}</div>
        <div class="post-price">${p.priceList}</div>
        <div class="btn-group">
          <a href="${p.driveLink}" target="_blank" class="btn btn-primary">Lihat Foto</a>
          <a href="https://wa.me/${waNum}?text=${waText}" target="_blank" class="btn btn-success">Order WA</a>
        </div>
        ${
          canDelete
            ? `<button type="button" class="btn btn-danger btn-sm" style="width:100%; margin-top:8px;" onclick="deletePost('${p.id}')">Hapus Postingan</button>`
            : ""
        }
      </div>
    `;
  });
  listEl.innerHTML = html;
}

window.filterPosts = () => {
  const keyword = document.getElementById("searchInput").value.toLowerCase();
  const filtered = allPostsCache.filter(
    (p) =>
      p.title.toLowerCase().includes(keyword) ||
      p.fgBrand.toLowerCase().includes(keyword)
  );
  renderPosts(filtered);
};

window.deletePost = async (postId) => {
  if (!confirm("Yakin hapus postingan ini?")) return;
  await deleteDoc(doc(db, "posts", postId));
  loadPublicPosts();
};

// PANEL ADMIN: KELOLA AKUN FG
async function loadAllUsersForAdmin() {
  const usersEl = document.getElementById("fgUsersList");
  const snap = await getDocs(collection(db, "users"));
  let html = "";
  snap.forEach((uDoc) => {
    const u = uDoc.data();
    if (u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) return;
    html += `
      <div class="admin-user-item">
        <div style="font-weight:bold; font-size:14px;">
          ${u.brand} <span class="${
      u.status === "approved" ? "status-approved" : "status-pending"
    }">${u.status.toUpperCase()}</span>
        </div>
        <div class="admin-user-meta">Email: ${u.email} | WA: ${formatWaNumber(u.wa)}</div>
        <div class="admin-actions">
          <button type="button" class="btn btn-success" onclick="setUserStatus('${uDoc.id}', 'approved')">Setujui (Approve)</button>
          <button type="button" class="btn btn-danger" onclick="setUserStatus('${uDoc.id}', 'pending')">Tangguhkan</button>
        </div>
      </div>
    `;
  });
  usersEl.innerHTML =
    html || "<p class='muted-text'>Belum ada FG lain yang mendaftar.</p>";
}

window.setUserStatus = async (uid, newStatus) => {
  await updateDoc(doc(db, "users", uid), { status: newStatus });
  alert("Status FG berhasil diubah menjadi: " + newStatus);
  loadAllUsersForAdmin();
};

loadPublicPosts();
