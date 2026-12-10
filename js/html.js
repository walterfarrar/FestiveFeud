export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

export function raw(value) {
  return { __html: String(value ?? '') };
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((part, index) => {
    out += part;
    if (index >= values.length) return;
    const value = values[index];
    out += value && typeof value === 'object' && value.__html != null ? value.__html : esc(value);
  });
  return out;
}

export function h(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'hidden') {
      node.hidden = Boolean(value);
      continue;
    }
    if (key === 'class') node.className = value;
    else node.setAttribute(key, String(value));
  }
  for (const kid of kids) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}
