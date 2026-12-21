// The scrolling grid clips its children. Mount the moving tray on the cabinet
// itself so its front and translucent walls can extend past the frame.
export function openDrawer(rack, drawers, button) {
  const tray = document.createElement("div");
  tray.className = "pull";
  tray.inert = true;
  const face = button.cloneNode(true);
  face.removeAttribute("data-slot");
  face.className = "drawer selected front";
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = button;
  Object.assign(tray.style, {
    left: drawers.offsetLeft + offsetLeft + "px",
    top: drawers.offsetTop + offsetTop - drawers.scrollTop + "px",
    width: offsetWidth + "px",
    height: offsetHeight + "px",
  });
  tray.innerHTML =
    '<div class="floor"></div><div class="wall"></div><div class="wall right"></div>';
  tray.append(face);
  rack.append(tray);
  button.classList.add("vacant");
  const stop = () => {
    tray.remove();
    button.classList.remove("vacant");
    drawers.removeEventListener("scroll", onScroll);
  };
  const initialScroll = drawers.scrollTop;
  const onScroll = () => {
    if (drawers.scrollTop !== initialScroll) stop();
  };
  drawers.addEventListener("scroll", onScroll);
  tray.addEventListener("animationend", stop);
  return stop;
}

// Float the live WebGL canvas above the tray, then dock it for inspection.
export function lift(canvas, button, target) {
  const rect = button.getBoundingClientRect();
  const dock = target.getBoundingClientRect();
  const width = Math.min(innerWidth - 28, Math.max(180, rect.width * 2));
  const x = Math.max(
    14,
    Math.min(innerWidth - width - 14, rect.left + (rect.width - width) / 2),
  );
  const y = Math.max(
    12,
    Math.min(innerHeight - width / 2 - 12, rect.top - width / 2 + 14),
  );
  const holder = document.createElement("div");
  holder.className = "lift";
  Object.assign(holder.style, {
    left: x + "px",
    top: y + "px",
    width: width + "px",
  });
  target.style.aspectRatio = "2";
  document.body.append(holder);
  holder.append(canvas);
  const visible =
    dock.top >= 0 &&
    dock.top + dock.width / 2 <= innerHeight &&
    !document.querySelector("#stage.full");
  const end = visible
    ? "translate(" +
      (dock.left - x) +
      "px," +
      (dock.top - y) +
      "px) scale(" +
      dock.width / width +
      ")"
    : "translateY(-18px) scale(.87)";
  const animation = holder.animate(
    [
      { transform: "translateY(55px) scale(.12)", opacity: 0 },
      { transform: "translateY(-5px) scale(1.06)", opacity: 1, offset: 0.24 },
      { transform: "none", opacity: 1, offset: 0.34 },
      { transform: "none", opacity: 1, offset: 0.71 },
      { transform: end, opacity: visible ? 1 : 0 },
    ],
    { delay: 170, duration: 1300, fill: "both", easing: "ease-in-out" },
  );
  const finish = () => {
    animation.cancel();
    if (canvas.parentNode === holder) target.append(canvas);
    holder.remove();
  };
  animation.onfinish = finish;
  return finish;
}
