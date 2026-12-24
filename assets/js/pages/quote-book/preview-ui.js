// 이미지 미리보기 모달의 DOM 렌더링 전용 모듈

export function openImagePreview(title, url) {
        // 하위 호환: 단일 URL 미리보기
        openPreviewLayer({
            title: title || '미리보기',
            selectedUrl: url || '',
            items: url ? [{ key: 'single', label: title || '미리보기', url }] : [],
            emptyText: '등록된 이미지가 없습니다.',
            categoryKey: null,
            categoryLabel: null
        });
    }

export function openPreviewLayer({ title, selectedUrl, items = [], emptyText = '등록된 이미지가 없습니다.', categoryKey = null, categoryLabel = null } = {}) {
        const modal = document.getElementById('image-preview-modal');
        const img = document.getElementById('image-preview-img');
        const t = document.getElementById('image-preview-title');
        const msg = document.getElementById('image-preview-message');
        const thumbs = document.getElementById('image-preview-thumbs');
        const count = document.getElementById('image-preview-count');
        const badge = document.getElementById('image-preview-badge');

        if (!modal || !img || !t || !msg || !thumbs) return;

        // 제목/배지
        t.textContent = title || '미리보기';
        if (badge) {
            const names = { coverPaper: '표지', innerPaper: '내지', binding: '제본' };
            badge.textContent = categoryKey ? (categoryLabel || names[categoryKey] || '') : '';
            badge.classList.toggle('hidden', !badge.textContent);
        }
        if (modal) {
            modal.dataset.category = categoryKey || '';
        }

        // 메시지 / 메인이미지
        const hasMain = !!selectedUrl;
        if (hasMain) {
            img.src = selectedUrl;
            img.classList.remove('hidden');
            msg.classList.add('hidden');
            msg.textContent = '';
        } else {
            img.src = '';
            img.classList.add('hidden');
            msg.textContent = emptyText;
            msg.classList.remove('hidden');
        }

        // 썸네일(등록된 것만)
        thumbs.innerHTML = '';
        const safeItems = (items || []).filter(it => it && it.url);
        if (count) count.textContent = safeItems.length ? `${safeItems.length}개` : '';

        if (safeItems.length === 0) {
            // 등록된 이미지가 하나도 없으면 안내만
            if (!hasMain) {
                msg.textContent = emptyText;
                msg.classList.remove('hidden');
            }
        } else {
            for (const it of safeItems) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'preview-thumb';
                const picture = document.createElement('img');
                picture.src = it.url;
                picture.alt = '';
                const name = document.createElement('span');
                name.textContent = it.label || it.key || '';
                btn.append(picture, name);
                btn.addEventListener('click', () => {
                    img.src = it.url;
                    img.classList.remove('hidden');
                    msg.classList.add('hidden');
                    msg.textContent = '';
                });
                thumbs.appendChild(btn);
            }
        }

        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

export function closeImagePreview() {
        const modal = document.getElementById('image-preview-modal');
        const img = document.getElementById('image-preview-img');
        const msg = document.getElementById('image-preview-message');
        const thumbs = document.getElementById('image-preview-thumbs');
        const count = document.getElementById('image-preview-count');

        if (img) img.src = '';
        if (msg) { msg.textContent = ''; msg.classList.add('hidden'); }
        if (thumbs) thumbs.innerHTML = '';
        if (count) count.textContent = '';

        modal?.classList.add('hidden');
        modal?.classList.remove('flex');
    }
