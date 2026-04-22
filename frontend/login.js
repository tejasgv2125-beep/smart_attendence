function login() {
  if (
    user.value === "admin" &&
    pass.value === "1234"
  ) {
    localStorage.setItem("login", true);
    window.location = "index.html";
  } else {
    alert("Invalid");
  }
}