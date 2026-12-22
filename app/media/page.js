"use client";

import { useState, useEffect } from "react";
import { uploadMedia, deleteMedia, lastSeen, load, normalizeMediaUrl } from "../lib/api";
import LoadError from "../components/LoadError";
import { Upload, Trash2, Image as ImageIcon, Video, FileText } from "lucide-react";
import { useToast } from "../components/ToastProvider";
import DeleteDialog from "../components/DeleteDialog";

export default function MediaLibraryPage() {
  const { showSuccess, showError } = useToast();
  const [deleting, setDeleting] = useState(null); // what the delete dialog asks about
  const [media, setMedia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [imageErrors, setImageErrors] = useState({});

  useEffect(() => {
    fetchMedia();
  }, []);

  async function fetchMedia() {
    try {
      const saved = lastSeen("/api/media");
      if (saved) setMedia(saved);
      setLoading(!saved);
      setError("");
      const res = await load("/api/media");
      setMedia(res.data);
    } catch (err) {
      setError(err.response?.data?.error || "Your files did not load.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      setUploading(true);
      const formData = new FormData();
      formData.append("file", file);
      
      await uploadMedia(formData);
      showSuccess(`File "${file.name}" uploaded successfully to media storage.`);
      await fetchMedia();
    } catch (err) {
      showError(err.response?.data?.error || "Failed to upload media.");
      console.error(err);
    } finally {
      setUploading(false);
      e.target.value = null; 
    }
  };

  const handleDelete = (item) =>
    setDeleting({
      title: "Delete this file?",
      text: `${item.original_name} is removed from your media library.`,
      action: "Delete file",
      backup: { type: "media", id: item.id, name: item.original_name },
      run: async () => {
        await deleteMedia(item.id);
        setMedia((prev) => prev.filter((m) => m.id !== item.id));
        showSuccess("File deleted.");
      },
    });

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Media Library</h1>
        <label className="btn-primary" style={{ cursor: "pointer", display: "inline-flex", gap: "8px", alignItems: "center" }}>
          {uploading ? (
            <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
          ) : (
            <Upload size={18} />
          )}
          Upload New Media
          <input type="file" className="hidden" onChange={handleFileUpload} accept="image/*,video/*" disabled={uploading} />
        </label>
      </div>

      <div className="page-content">
        {error && <LoadError text={error} onRetry={fetchMedia} />}

        {error && media.length === 0 ? null : loading ? (
          <div className="loading-container">
            <div className="loading-spinner" />
          </div>
        ) : media.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "80px 20px",
              textAlign: "center",
              color: "var(--text-secondary)",
            }}
          >
            <div
              style={{
                width: "72px",
                height: "72px",
                background: "var(--bg-tertiary)",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "16px",
                color: "var(--accent)",
              }}
            >
              <ImageIcon size={32} />
            </div>
            <h2
              style={{
                fontSize: "20px",
                fontWeight: "600",
                color: "var(--text-primary)",
                marginBottom: "8px",
              }}
            >
              No media found
            </h2>
            <p style={{ fontSize: "14.5px", maxWidth: "400px", lineHeight: 1.6 }}>
              Upload an image or video to get started.
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "16px" }}>
            {media.map((item) => (
              <div key={item.id} className="ui-card animate-fade-in" style={{ padding: "0", overflow: "hidden", position: "relative", display: "flex", flexDirection: "column" }}>
                <div style={{ aspectRatio: "1/1", background: "var(--bg-tertiary)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                  {item.resource_type === 'video' ? (
                    <video src={normalizeMediaUrl(item.media_url)} style={{ width: "100%", height: "100%", objectFit: "cover" }} controls />
                  ) : imageErrors[item.id] ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", color: "var(--text-muted)" }}>
                      <ImageIcon size={32} style={{ opacity: 0.5 }} />
                      <span style={{ fontSize: "12px", fontWeight: "500" }}>Image not found</span>
                    </div>
                  ) : (
                    <img 
                      src={normalizeMediaUrl(item.media_url)} 
                      alt="" 
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      onError={() => setImageErrors(prev => ({ ...prev, [item.id]: true }))}
                    />
                  )}
                </div>
                <div style={{ padding: "12px" }}>
                  <p style={{ fontSize: "14.5px", fontWeight: "600", color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={item.original_name}>
                    {item.original_name}
                  </p>
                  <p style={{ fontSize: "12.5px", color: "var(--text-muted)", marginTop: "4px" }}>
                    {item.resource_type}
                  </p>
                </div>
                
                <button 
                  onClick={() => handleDelete(item)}
                  style={{
                    position: "absolute",
                    top: "8px",
                    right: "8px",
                    padding: "8px",
                    background: "rgba(255, 0, 0, 0.9)",
                    color: "white",
                    border: "none",
                    borderRadius: "50%",
                    cursor: "pointer",
                    boxShadow: "var(--shadow-sm)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                  title="Delete"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {deleting && <DeleteDialog {...deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
