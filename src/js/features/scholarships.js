/**
 * Scholarship and college admission deadlines (Section 7.10).
 * Two separate dates per entry (admission and funding) + editable document checklist.
 */

import { generateId, getStorage } from "../core/storage.js";
import { createDatePairElement } from "../core/dates.js";
import { escapeHtml } from "../core/ui.js";

const DEFAULT_DOCS = [
  "Transcripts",
  "Recommendation letters",
  "Essays / statement of purpose",
  "Financial papers",
];

export async function renderScholarshipsView(container, { settings }) {
  const storage = getStorage();
  const items = await storage.getAll("scholarships");

  container.innerHTML = `
    <div class="split-grid">
      <section class="card">
        <h2>Add scholarship / admission</h2>
        <form id="sch-form">
          <div class="field">
            <label class="field__label" for="sch-title">Program / scholarship name</label>
            <input class="input" id="sch-title" name="title" type="text" required placeholder="e.g. MSc Scholarship" />
          </div>
          <div class="field">
            <label class="field__label" for="sch-adm">Admission deadline</label>
            <input class="input" id="sch-adm" name="admissionDate" type="date" />
          </div>
          <div class="field">
            <label class="field__label" for="sch-fund">Funding deadline</label>
            <input class="input" id="sch-fund" name="fundingDate" type="date" />
          </div>
          <button type="submit" class="btn btn--primary">Save application</button>
        </form>
      </section>

      <section class="card">
        <h2>Your applications (${items.length})</h2>
        <div id="sch-list"></div>
      </section>
    </div>
  `;

  const listWrap = container.querySelector("#sch-list");
  if (!items.length) {
    listWrap.innerHTML = `<div class="empty-state">No applications added yet.</div>`;
  } else {
    for (const item of items) {
      const card = document.createElement("div");
      card.className = "card";
      card.style.marginBottom = "0.75rem";
      card.style.background = "var(--color-bg-elevated)";

      const head = document.createElement("div");
      head.className = "row-actions";
      head.style.justifyContent = "space-between";
      head.innerHTML = `<strong>${escapeHtml(item.title)}</strong><button type="button" class="btn btn--danger btn--sm" data-del="${escapeHtml(item.id)}">Delete</button>`;
      card.appendChild(head);

      const datesRow = document.createElement("div");
      datesRow.className = "row-actions";
      datesRow.style.margin = "0.5rem 0";
      if (item.admissionDate) {
        const w = document.createElement("div");
        w.innerHTML = `<div class="field__hint">Admission:</div>`;
        w.appendChild(createDatePairElement(item.admissionDate, settings.showNepaliDate));
        datesRow.appendChild(w);
      }
      if (item.fundingDate) {
        const w = document.createElement("div");
        w.innerHTML = `<div class="field__hint">Funding:</div>`;
        w.appendChild(createDatePairElement(item.fundingDate, settings.showNepaliDate));
        datesRow.appendChild(w);
      }
      card.appendChild(datesRow);

      const docsUl = document.createElement("ul");
      docsUl.className = "list-clean";
      for (let i = 0; i < (item.docs || []).length; i += 1) {
        const d = item.docs[i];
        const li = document.createElement("li");
        li.className = "switch-row";
        li.innerHTML = `
          <label><input type="checkbox" data-doc="${i}" ${d.done ? "checked" : ""} /> ${escapeHtml(d.name)}</label>
        `;
        li.querySelector("input").addEventListener("change", async (e) => {
          item.docs[i].done = e.target.checked;
          await storage.put("scholarships", item);
        });
        docsUl.appendChild(li);
      }
      card.appendChild(docsUl);

      const addDocBtn = document.createElement("button");
      addDocBtn.type = "button";
      addDocBtn.className = "btn btn--sm";
      addDocBtn.style.marginTop = "0.5rem";
      addDocBtn.textContent = "Add document";
      addDocBtn.addEventListener("click", async () => {
        const name = prompt("Document name:");
        if (!name || !name.trim()) return;
        item.docs = [...(item.docs || []), { name: name.trim(), done: false }];
        await storage.put("scholarships", item);
        renderScholarshipsView(container, { settings });
      });
      card.appendChild(addDocBtn);

      head.querySelector("[data-del]").addEventListener("click", async () => {
        await storage.delete("scholarships", item.id);
        renderScholarshipsView(container, { settings });
      });

      listWrap.appendChild(card);
    }
  }

  container.querySelector("#sch-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    await storage.put("scholarships", {
      id: generateId("sch"),
      title: f.title.value.trim(),
      admissionDate: f.admissionDate.value,
      fundingDate: f.fundingDate.value,
      docs: DEFAULT_DOCS.map((name) => ({ name, done: false })),
    });
    renderScholarshipsView(container, { settings });
  });
}
