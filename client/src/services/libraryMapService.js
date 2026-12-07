import api from './api'

export const libraryMapService = {
  getMap: () => api.get('/library/map'),
  updateLocation: (bookId, data) => api.put(`/books/${bookId}/location`, data),
}
