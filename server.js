const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

let issuedCount = 0;
let waitingNumbers = [];
let counters = [
  { id: 1, currentNumber: null, status: 'closed', claimed: false },
  { id: 2, currentNumber: null, status: 'closed', claimed: false },
  { id: 3, currentNumber: null, status: 'closed', claimed: false },
  { id: 4, currentNumber: null, status: 'closed', claimed: false },
  { id: 5, currentNumber: null, status: 'closed', claimed: false },
  { id: 6, currentNumber: null, status: 'closed', claimed: false },
  { id: 7, currentNumber: null, status: 'closed', claimed: false },
  { id: 8, currentNumber: null, status: 'closed', claimed: false },
  { id: 9, currentNumber: null, status: 'closed', claimed: false }
];
const activePetugas = new Map();
let marqueeText = "🏢 POS INDONESIA – Layanan Hanya untuk Anda • Jaga Kesehatan • Patuhi Protokol • Terima Kasih atas Kepercayaan Anda 🏢";

io.on('connection', (socket) => {
  socket.emit('state', {
    issued: issuedCount,
    waiting: waitingNumbers,
    counters: counters,
    marquee: marqueeText
  });

  socket.on('take number', () => {
    issuedCount++;
    waitingNumbers.push(issuedCount);
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
    socket.emit('taken', { number: issuedCount });
  });

  socket.on('activate counter', (data) => {
    const counterId = data.counterId;
    const counter = counters.find(c => c.id === counterId);
    if (!counter) {
      socket.emit('error', 'Loket tidak ditemukan');
      return;
    }
    if (counter.claimed) {
      socket.emit('error', 'Loket sedang digunakan oleh petugas lain');
      return;
    }
    counter.claimed = true;
    counter.status = 'open';
    activePetugas.set(counterId, socket.id);
    socket.claimedCounter = counterId;
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
    socket.emit('activated', { counterId });
  });

  socket.on('deactivate counter', (data) => {
    const counterId = data.counterId;
    if (socket.claimedCounter !== counterId) {
      socket.emit('error', 'Anda tidak memiliki hak untuk menonaktifkan loket ini');
      return;
    }
    const counter = counters.find(c => c.id === counterId);
    if (counter) {
      counter.claimed = false;
      counter.status = 'closed';
      activePetugas.delete(counterId);
      delete socket.claimedCounter;
      io.emit('state', {
        issued: issuedCount,
        waiting: waitingNumbers,
        counters: counters,
        marquee: marqueeText
      });
      socket.emit('deactivated', { counterId });
    }
  });

  socket.on('call next', (data) => {
    const counterId = data.counterId;
    if (socket.claimedCounter && socket.claimedCounter !== counterId) {
      socket.emit('error', 'Anda tidak memiliki akses ke loket ini');
      return;
    }
    const counter = counters.find(c => c.id === counterId);
    if (!counter) {
      socket.emit('error', 'Loket tidak ditemukan');
      return;
    }
    if (counter.status !== 'open') {
      socket.emit('error', 'Loket sedang tutup/istirahat');
      return;
    }
    if (waitingNumbers.length === 0) {
      socket.emit('error', 'Tidak ada antrean yang belum dipanggil');
      return;
    }
    const nextNumber = waitingNumbers.shift();
    counter.currentNumber = nextNumber;
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
    io.emit('call', {
      number: nextNumber,
      counter: counterId
    });
  });

  socket.on('recall', (data) => {
    const counterId = data.counterId;
    if (socket.claimedCounter && socket.claimedCounter !== counterId) {
      socket.emit('error', 'Anda tidak memiliki akses ke loket ini');
      return;
    }
    const counter = counters.find(c => c.id === counterId);
    if (!counter) {
      socket.emit('error', 'Loket tidak ditemukan');
      return;
    }
    if (counter.status !== 'open') {
      socket.emit('error', 'Loket sedang tutup/istirahat');
      return;
    }
    if (counter.currentNumber === null) {
      socket.emit('error', 'Belum ada nomor dipanggil di loket ini');
      return;
    }
    io.emit('call', {
      number: counter.currentNumber,
      counter: counterId
    });
  });

  socket.on('set status', (data) => {
    const { counterId, status } = data;
    const counter = counters.find(c => c.id === counterId);
    if (!counter) {
      socket.emit('error', 'Loket tidak ditemukan');
      return;
    }
    counter.status = status;
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('admin set issued', (data) => {
    const newIssued = parseInt(data.issued);
    if (isNaN(newIssued) || newIssued < 0 || newIssued < (waitingNumbers.length > 0 ? Math.max(...waitingNumbers) : 0)) {
      socket.emit('error', 'Nomor terakhir tidak valid (harus >= nomor antrian tertinggi)');
      return;
    }
    issuedCount = newIssued;
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('admin add waiting', (data) => {
    const number = parseInt(data.number);
    if (isNaN(number) || number <= 0) {
      socket.emit('error', 'Nomor antrian tidak valid');
      return;
    }
    if (waitingNumbers.includes(number)) {
      socket.emit('error', 'Nomor antrian sudah ada');
      return;
    }
    waitingNumbers.push(number);
    waitingNumbers.sort((a,b) => a - b);
    if (number > issuedCount) issuedCount = number;
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('admin remove waiting', (data) => {
    const number = parseInt(data.number);
    if (isNaN(number)) {
      socket.emit('error', 'Nomor antrian tidak valid');
      return;
    }
    const index = waitingNumbers.indexOf(number);
    if (index === -1) {
      socket.emit('error', 'Nomor antrian tidak ditemukan');
      return;
    }
    waitingNumbers.splice(index, 1);
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('admin clear waiting', () => {
    waitingNumbers = [];
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('admin set marquee', (data) => {
    marqueeText = data.text;
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('reset', () => {
    issuedCount = 0;
    waitingNumbers = [];
    counters.forEach(c => {
      c.currentNumber = null;
      c.status = 'closed';
      c.claimed = false;
    });
    activePetugas.clear();
    marqueeText = "POS INDONESIA KCU Palangkaraya 73000 – Layanan Hanya untuk Anda • Jaga Kesehatan • Patuhi Protokol • Terima Kasih atas Kepercayaan Anda";
    io.emit('state', {
      issued: issuedCount,
      waiting: waitingNumbers,
      counters: counters,
      marquee: marqueeText
    });
  });

  socket.on('disconnect', () => {
    if (socket.claimedCounter) {
      const counterId = socket.claimedCounter;
      const counter = counters.find(c => c.id === counterId);
      if (counter) {
        counter.claimed = false;
        counter.status = 'closed';
        activePetugas.delete(counterId);
        io.emit('state', {
          issued: issuedCount,
          waiting: waitingNumbers,
          counters: counters,
          marquee: marqueeText
        });
      }
    }
  });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});