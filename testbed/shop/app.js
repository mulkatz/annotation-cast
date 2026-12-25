const products = {
  daypack: { name: 'Ridge Daypack 20L', price: 49.9 },
  bottle: { name: 'Insulated Trail Bottle', price: 24.5 },
  jacket: {
    name: 'Ultralight Waterproof Hiking Jacket with Taped Seams',
    price: 129,
  },
  stove: { name: 'Camp Stove Mini', price: 39 },
};

let cart = [];

const money = (value) => `$${value.toFixed(2)}`;

function updateBadge() {
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  document.getElementById('cart-badge').textContent = `Cart (${count})`;
}

function subtotal() {
  return cart.reduce((sum, line) => sum + products[line.id].price, 0);
}

function renderCart() {
  const list = document.getElementById('cart-items');
  list.replaceChildren(
    ...cart.map((line) => {
      const item = document.createElement('li');
      item.className = 'cart-line';
      item.dataset.id = line.id;

      const name = document.createElement('span');
      name.textContent = products[line.id].name;

      const quantity = document.createElement('input');
      quantity.type = 'number';
      quantity.min = '1';
      quantity.value = String(line.quantity);
      quantity.setAttribute('aria-label', `Quantity of ${name.textContent}`);
      quantity.addEventListener('change', () => {
        line.quantity = Math.max(1, Number.parseInt(quantity.value, 10) || 1);
        renderCart();
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => {
        cart.remove(line.id);
        renderCart();
        updateBadge();
      });

      item.append(name, quantity, remove);
      return item;
    }),
  );
  document.getElementById('cart-empty').hidden = cart.length > 0;
  document.getElementById('subtotal').textContent = money(subtotal());
}

function addToCart(id) {
  const line = cart.find((entry) => entry.id === id);
  if (line) line.quantity += 1;
  else cart.push({ id, quantity: 1 });
  renderCart();
}

for (const button of document.querySelectorAll('.add')) {
  button.addEventListener('click', () => addToCart(button.dataset.id));
}

const dialog = document.getElementById('size-guide');
document.getElementById('size-guide-open').addEventListener('click', () => {
  dialog.hidden = false;
});
document.getElementById('size-guide-close').addEventListener('click', () => {
  dialog.hidden = true;
});

document.getElementById('newsletter').addEventListener('submit', (event) => {
  event.preventDefault();
  const email = document.getElementById('newsletter-email').value;
  const status = document.getElementById('newsletter-status');
  status.textContent = 'Subscribing…';
  fetch('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
    .then(() => {
      status.textContent = 'Thanks! You are subscribed.';
    })
    .catch(() => {
      status.textContent = 'Something went wrong. Please try again.';
    });
});

renderCart();
updateBadge();
