if (!localStorage.getItem("login")) {
  window.location = "login.html";
}

let students = JSON.parse(localStorage.getItem("students")) || [];
let totalDays = Number(localStorage.getItem("totalDays")) || 0;

/* Loader */
window.onload = () => {
  loader.style.display = "none";
};

/* Toast */
function showToast(msg) {
  const t = document.createElement("div");
  t.innerText = msg;
  t.style = "position:fixed;bottom:20px;right:20px;background:#00c6ff;padding:10px;border-radius:6px;";
  document.body.appendChild(t);
  setTimeout(()=>t.remove(),2000);
}

/* Theme */
function toggleTheme() {
  document.body.classList.toggle("light");
}

/* Stats */
function updateStats() {
  count.innerText = students.length;
  days.innerText = totalDays;
}

/* Add */
function addStudent() {
  if (!name.value) return;

  students.push({ name: name.value, present: 0 });
  localStorage.setItem("students", JSON.stringify(students));

  name.value = "";
  display();
  updateStats();
  loadChart();
  showToast("Added ✅");
}

/* Day */
function startDay() {
  totalDays++;
  localStorage.setItem("totalDays", totalDays);
  updateStats();
}

/* Mark */
function mark(i) {
  students[i].present++;
  localStorage.setItem("students", JSON.stringify(students));
  display();
  loadChart();
}

/* Delete */
function deleteStudent(i) {
  students.splice(i,1);
  localStorage.setItem("students", JSON.stringify(students));
  display();
  updateStats();
}

/* Search */
function searchStudent() {
  const val = search.value.toLowerCase();
  const filtered = students.filter(s=>s.name.toLowerCase().includes(val));
  display(filtered);
}

/* Display */
function display(data = students) {
  if (students.length === 0) {
    list.innerHTML = "<p>No students yet 😄</p>";
    return;
  }

  list.innerHTML = "";
  data.forEach((s,i)=>{
    list.innerHTML += `
      <div class="student">
        👤 ${s.name} (${s.present})
        <div>
          <button onclick="mark(${i})">✔</button>
          <button onclick="deleteStudent(${i})">🗑</button>
        </div>
      </div>
    `;
  });
}

/* Charts */
function loadChart() {
  new Chart(chart, {
    type:"bar",
    data:{
      labels: students.map(s=>s.name),
      datasets:[{
        data: students.map(s =>
          totalDays===0 ? 0 : Math.round((s.present/totalDays)*100)
        )
      }]
    }
  });

  new Chart(pieChart, {
    type:"pie",
    data:{
      labels:["Present","Absent"],
      datasets:[{
        data:[
          students.reduce((a,s)=>a+s.present,0),
          (totalDays*students.length)-students.reduce((a,s)=>a+s.present,0)
        ]
      }]
    }
  });
}

/* Face */
function startFace() {
  showToast("Face Recognition Module 🎥");
}

display();
updateStats();
loadChart();