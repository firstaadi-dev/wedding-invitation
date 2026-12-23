// Regional invitation themes. Every color, pattern and 3D model is generated in code;
// the themes ship no image files.
export const regionalThemes = [
  {
    id: 'jawa', name: 'Jawa', title: 'Keraton Jawa',
    note: 'Pendopo joglo, gunungan wayang, motif kawung, taburan melati',
    pattern: 'kawung', scene: 'joglo', petals: 'melati',
    palette: {deep: '#1d130c', mid: '#3b2618', accent: '#c9a35b', accent2: '#8a5a2b', light: '#f3e6cc', ink: '#2b1d12', button: '#7a4a22'},
  },
  {
    id: 'sunda', name: 'Sunda', title: 'Pasundan',
    note: 'Rumah julang ngapak, anyaman bilik bambu, daun berguguran',
    pattern: 'bilik', scene: 'julang', petals: 'daun',
    palette: {deep: '#0f1f17', mid: '#21402f', accent: '#d9b26b', accent2: '#7fa36b', light: '#f1ead6', ink: '#1d2a20', button: '#2f5d46'},
  },
  {
    id: 'minang', name: 'Minangkabau', title: 'Ranah Minang',
    note: 'Rumah gadang bergonjong, motif pucuk rebung, kilau emas',
    pattern: 'rebung', scene: 'gadang', petals: 'emas',
    palette: {deep: '#1a0707', mid: '#5c1212', accent: '#d9a92e', accent2: '#a3271f', light: '#f6e7c4', ink: '#2a0d0d', button: '#8b1e1e'},
  },
  {
    id: 'batak', name: 'Batak', title: 'Tano Batak',
    note: 'Rumah bolon di tepi Danau Toba, gorga merah-putih-hitam',
    pattern: 'gorga', scene: 'bolon', petals: 'bara',
    palette: {deep: '#0c0a0a', mid: '#2a1414', accent: '#c4302b', accent2: '#ece5da', light: '#f2ece3', ink: '#1a1212', button: '#9b1b1b'},
  },
  {
    id: 'bali', name: 'Bali', title: 'Pulau Dewata',
    note: 'Candi bentar dan penjor, motif patra, bunga kamboja',
    pattern: 'patra', scene: 'bentar', petals: 'kamboja',
    palette: {deep: '#1b0f0b', mid: '#4a2418', accent: '#e6b85c', accent2: '#b0533a', light: '#f7ecd9', ink: '#2a1710', button: '#8f3a24'},
  },
  {
    id: 'bugis', name: 'Bugis', title: 'Tanah Bugis',
    note: 'Kapal pinisi di laut lepas, kotak lipa’ sabbe, kilau bintang',
    pattern: 'sabbe', scene: 'pinisi', petals: 'bintang',
    palette: {deep: '#06121f', mid: '#0f2d4a', accent: '#e0b14f', accent2: '#b1306a', light: '#eef0f2', ink: '#0d1b2a', button: '#8a2556'},
  },
];

export const colorThemes = [
  {id: 'joglo', name: 'Joglo Hutan', note: 'Ilustrasi hutan dan joglo, tampilan asli'},
  {id: 'malam', name: 'Malam Biru', note: 'Ilustrasi asli dengan warna biru malam dan emas'},
  {id: 'marun', name: 'Marun', note: 'Ilustrasi asli dengan warna marun dan rose gold'},
  {id: 'putih', name: 'Putih Klasik', note: 'Terang dan sederhana, tanpa ilustrasi'},
];

export const themeIds = [...colorThemes, ...regionalThemes].map(theme => theme.id);
export const regionalTheme = id => regionalThemes.find(theme => theme.id === id) || null;
