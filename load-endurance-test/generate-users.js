const fs = require('fs');
const XLSX = require('xlsx');

const totalUsers = { Admin: 10, Guru: 40, Koordinator: 10, Siswa: 30, Yayasan: 10 };
const allUsers = [];
const k6Json = { Admin: [], Guru: [], Koordinator: [], Siswa: [], Yayasan: [] };

let counter = 1;

function generateRoleData(role, count, prefixEmail, prefixName) {
  for (let i = 1; i <= count; i++) {
    const isTeacherOrStudent = role === 'Guru' || role === 'Siswa';
    const identifier = isTeacherOrStudent ? `${role === 'Guru' ? 'NIP' : 'NIS'}2026${i.toString().padStart(3, '0')}` : '-';
    
    // Data untuk tabel Excel
    allUsers.push({
      No: counter++,
      Nama: `${prefixName} ${i}`,
      Email: `${prefixEmail}${i}@load.test`,
      Password: 'password123',
      Role: role,
      'NIS/NIP': identifier
    });

    // Data untuk k6
    const jsonRole = role === 'Tim Yayasan' ? 'Yayasan' : role;
    k6Json[jsonRole].push({ email: `${prefixEmail}${i}@load.test`, password: 'password123' });
  }
}

// Eksekusi pembuatan data
generateRoleData('Admin', totalUsers.Admin, 'admin', 'Admin Load');
generateRoleData('Guru', totalUsers.Guru, 'guru', 'Guru Load');
generateRoleData('Koordinator', totalUsers.Koordinator, 'koord', 'Koord Load');
generateRoleData('Siswa', totalUsers.Siswa, 'siswa', 'Siswa Load');
generateRoleData('Tim Yayasan', totalUsers.Yayasan, 'yayasan', 'Yayasan Load');

// 1. Generate File XLSX
const worksheet = XLSX.utils.json_to_sheet(allUsers);
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, worksheet, 'Users Load Test');
XLSX.writeFile(workbook, 'users-import.xlsx');
console.log('✅ File users-import.xlsx berhasil dibuat dengan rapi!');

// 2. Generate File JSON
Object.keys(k6Json).forEach(role => {
  const fileName = `users-${role.toLowerCase().replace(' ', '-')}.json`;
  fs.writeFileSync(fileName, JSON.stringify(k6Json[role], null, 2));
  console.log(`✅ File ${fileName} berhasil dibuat!`);
});