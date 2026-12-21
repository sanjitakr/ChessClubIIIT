from . import views
from django.urls import path, include

urlpatterns = [
    path('profile/lichess/', views.update_lichess_profile, name='update_lichess_profile'),
    path('profile/<str:username>/', views.user_profile, name='user_profile'),
    path('profile/', views.profile, name="profile"),
    path('api/profiles/<str:username>/lichess/', views.api_user_lichess, name='api_user_lichess'),
    path('api/profiles/', views.api_profiles, name='api_profiles'),
]